import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  Product,
  Batch,
  Transaction,
  ShelfLocation,
  WarehouseUser,
  SystemRules,
  UserRole,
  OperationRequest,
} from '@/data/mockData';

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://acpvtauhvofytdidegix.supabase.co';

const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFjcHZ0YXVodm9meXRkaWRlZ2l4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUzNjk0MDgsImV4cCI6MjExMDk0NTQwOH0.F--IV_2FyTxhyLjvu680m5ENmdvmpKWTT491tSKi4WM';

/**
 * HTTP başlıkları (Fetch API Headers) yalnızca ISO-8859-1 (ASCII) karakter kabul eder.
 * 'Depo Çalışanı' değerindeki 'ı' ve 'ş' karakterleri ByteString hatası fırlattığı için
 * başlık değeri ASCII'ye dönüştürülür (PostgreSQL get_current_user_role() bunu 'Depo Çalışanı' olarak çözer).
 */
function toAsciiRoleHeader(role: UserRole): string {
  if (role === 'Depo Çalışanı') return 'Depo Calisani';
  return role;
}

/**
 * Aktif kullanıcı rolünü (x-careup-role) ve kullanıcı kimliğini (x-careup-user-id)
 * HTTP başlığı olarak gönderen ve RLS fonksiyonlarıyla konuşan istemci oluşturucu.
 */
export function getSupabaseClient(
  role: UserRole = 'Admin',
  userId?: string
): SupabaseClient {
  const headers: Record<string, string> = {
    'x-careup-role': toAsciiRoleHeader(role),
  };
  if (userId) {
    // HTTP header'ları ASCII karakter kabul ettiği için güvenli temizleme
    headers['x-careup-user-id'] = userId.replace(/[^\x20-\x7E]/g, '');
  }
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: {
      headers,
    },
  });
}

export const supabase = getSupabaseClient('Admin');

/**
 * Supabase'den tüm depo verilerini (Ürünler + Partiler, Hareketler, Raflar, Personel, Kurallar) çeker.
 * Hareket geçmişi (transactions) aktif kullanıcının rolü ve kimliğiyle (RLS) filtrelenir.
 */
export async function fetchAllWarehouseData(
  role: UserRole = 'Depo Çalışanı',
  userId?: string
) {
  const client = getSupabaseClient(role, userId);

  const [productsRes, batchesRes, transactionsRes, shelvesRes, usersRes, rulesRes, requestsRes] =
    await Promise.all([
      client.from('products').select('*').order('created_at', { ascending: true }),
      client.from('batches').select('*').order('expiry_date', { ascending: true }),
      client.from('transactions').select('*').order('created_at', { ascending: false }),
      client.from('shelf_locations').select('*').order('code', { ascending: true }),
      client.from('warehouse_users').select('*').order('created_at', { ascending: true }),
      client.from('system_rules').select('*').eq('id', 1).maybeSingle(),
      client.from('operation_requests').select('*').order('created_at', { ascending: false }),
    ]);

  if (productsRes.error) throw productsRes.error;
  if (batchesRes.error) throw batchesRes.error;
  if (transactionsRes.error) throw transactionsRes.error;
  if (shelvesRes.error) throw shelvesRes.error;
  if (usersRes.error) throw usersRes.error;

  const batchesByProduct: Record<string, Batch[]> = {};
  (batchesRes.data || []).forEach((b: any) => {
    const mappedBatch: Batch = {
      batchId: b.batch_id,
      lotNumber: b.lot_number,
      expiryDate: b.expiry_date,
      quantity: b.quantity,
      shelfLocation: b.shelf_location,
      isQuarantine: b.is_quarantine,
    };
    if (!batchesByProduct[b.product_id]) {
      batchesByProduct[b.product_id] = [];
    }
    batchesByProduct[b.product_id].push(mappedBatch);
  });

  const products: Product[] = (productsRes.data || []).map((p: any) => ({
    id: p.id,
    sku: p.sku,
    barcode: p.barcode,
    name: p.name,
    subtitle: p.subtitle,
    form: p.form,
    unit: p.unit,
    servingsPerUnit: p.servings_per_unit ?? 30,
    unitsPerCarton: p.units_per_carton,
    category: p.category,
    minCriticalStock: p.min_critical_stock,
    zone: p.zone,
    storageCondition: p.storage_condition,
    imageUrl: p.image_url || undefined,
    batches: batchesByProduct[p.id] || [],
  }));

  const transactions: Transaction[] = (transactionsRes.data || []).map((t: any) => ({
    id: t.id,
    timestamp: t.timestamp,
    type: t.type,
    productSku: t.product_sku,
    productName: t.product_name,
    lotNumber: t.lot_number,
    amount: t.amount,
    unit: t.unit,
    sourceShelf: t.source_shelf,
    targetShelf: t.target_shelf,
    userRole: t.user_role,
    performedById: t.performed_by_id || undefined,
    performedByName: t.performed_by_name || undefined,
    performedByCode: t.performed_by_code || undefined,
    requestedById: t.requested_by_id || undefined,
    requestedByName: t.requested_by_name || undefined,
    requestedByCode: t.requested_by_code || undefined,
    requestedByRole: t.requested_by_role || undefined,
    note: t.note,
    isReversed: t.is_reversed,
  }));

  const shelves: ShelfLocation[] = (shelvesRes.data || []).map((s: any) => ({
    id: s.id,
    code: s.code,
    zone: s.zone,
    label: s.label,
    temperatureRule: s.temperature_rule,
    isActive: s.is_active,
  }));

  const users: WarehouseUser[] = (usersRes.data || []).map((u: any) => ({
    id: u.id,
    authUserId: u.auth_user_id,
    name: u.name,
    employeeCode: u.employee_code,
    email: u.email,
    role: u.role,
    assignedZone: u.assigned_zone,
    isActive: u.is_active,
  }));

  const systemRules: SystemRules | null = rulesRes.data
    ? {
        minExpiryDaysForExit: rulesRes.data.min_expiry_days_for_exit,
        enforceFefoPriority: rulesRes.data.enforce_fefo_priority,
        requireCountNote: rulesRes.data.require_count_note,
      }
    : null;

  const operationRequests: OperationRequest[] | null = requestsRes.error
    ? null
    : (requestsRes.data || []).map((r: any) => ({
        id: r.id,
        type: r.type,
        status: r.status,
        productId: r.product_id,
        productSku: r.product_sku,
        productName: r.product_name,
        productUnit: r.product_unit,
        lotNumber: r.lot_number,
        amount: r.amount,
        sourceShelf: r.source_shelf,
        targetShelf: r.target_shelf,
        expiryDate: r.expiry_date || undefined,
        allocations: Array.isArray(r.allocations) ? r.allocations : undefined,
        note: r.note || '',
        requestedById: r.requested_by_id,
        requestedByName: r.requested_by_name,
        requestedByCode: r.requested_by_code,
        requestedByRole: r.requested_by_role,
        createdAt: r.created_at
          ? new Date(r.created_at).toISOString().replace('T', ' ').substring(0, 16)
          : '',
        reviewedById: r.reviewed_by_id || undefined,
        reviewedByName: r.reviewed_by_name || undefined,
        reviewedByRole: r.reviewed_by_role || undefined,
        reviewedAt: r.reviewed_at
          ? new Date(r.reviewed_at).toISOString().replace('T', ' ').substring(0, 16)
          : undefined,
        reviewNote: r.review_note || undefined,
      }));

  return {
    products,
    transactions,
    shelves,
    users,
    systemRules,
    operationRequests,
  };
}

/**
 * Supabase'e yeni bir stok hareketi kaydeder.
 * Yeni actor/requester sütunları henüz migre edilmemişse geriye dönük uyumlu kayıt dener.
 */
export async function insertTransactionToSupabase(
  trx: Transaction,
  role: UserRole,
  userId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const sb = getSupabaseClient(role, userId);
    const basePayload = {
      id: trx.id,
      timestamp: trx.timestamp,
      type: trx.type,
      product_sku: trx.productSku,
      product_name: trx.productName,
      lot_number: trx.lotNumber,
      amount: trx.amount,
      unit: trx.unit,
      source_shelf: trx.sourceShelf,
      target_shelf: trx.targetShelf,
      user_role: trx.userRole,
      note: trx.note,
      is_reversed: Boolean(trx.isReversed),
    };

    const extendedPayload = {
      ...basePayload,
      performed_by_id: trx.performedById || null,
      performed_by_name: trx.performedByName || null,
      performed_by_code: trx.performedByCode || null,
      requested_by_id: trx.requestedById || null,
      requested_by_name: trx.requestedByName || null,
      requested_by_code: trx.requestedByCode || null,
      requested_by_role: trx.requestedByRole || null,
    };

    const { error } = await sb.from('transactions').insert(extendedPayload);
    if (!error) {
      return { success: true };
    }

    // Eğer yeni sütunlar veritabanında henüz yoksa temel sütunlarla tekrar dene
    if (error.code === 'PGRST204' || error.code === '42703' || /column/i.test(error.message || '')) {
      const { error: fallbackError } = await sb.from('transactions').insert(basePayload);
      if (!fallbackError) {
        return { success: true };
      }
      console.warn('Supabase transaction fallback insert error:', fallbackError.message);
      return { success: false, error: fallbackError.message };
    }

    console.warn('Supabase transaction insert error:', error.message);
    return { success: false, error: error.message };
  } catch (err: any) {
    console.warn('Supabase transaction insert exception:', err?.message || err);
    return { success: false, error: err?.message || String(err) };
  }
}

/**
 * Yalnızca operation_requests tablosunu Supabase'den çeker (hafif senkronizasyon için).
 */
export async function fetchOperationRequests(role: UserRole = 'Admin'): Promise<OperationRequest[] | null> {
  const client = getSupabaseClient(role);
  const { data, error } = await client
    .from('operation_requests')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('Supabase operation_requests fetch warning:', error.message);
    return null;
  }

  return (data || []).map((r: any) => ({
    id: r.id,
    type: r.type,
    status: r.status,
    productId: r.product_id,
    productSku: r.product_sku,
    productName: r.product_name,
    productUnit: r.product_unit,
    lotNumber: r.lot_number,
    amount: r.amount,
    sourceShelf: r.source_shelf,
    targetShelf: r.target_shelf,
    expiryDate: r.expiry_date || undefined,
    allocations: Array.isArray(r.allocations) ? r.allocations : undefined,
    note: r.note || '',
    requestedById: r.requested_by_id,
    requestedByName: r.requested_by_name,
    requestedByCode: r.requested_by_code,
    requestedByRole: r.requested_by_role,
    createdAt: r.created_at
      ? new Date(r.created_at).toISOString().replace('T', ' ').substring(0, 16)
      : '',
    reviewedById: r.reviewed_by_id || undefined,
    reviewedByName: r.reviewed_by_name || undefined,
    reviewedByRole: r.reviewed_by_role || undefined,
    reviewedAt: r.reviewed_at
      ? new Date(r.reviewed_at).toISOString().replace('T', ' ').substring(0, 16)
      : undefined,
    reviewNote: r.review_note || undefined,
  }));
}

/**
 * Supabase'e yeni bir hiyerarşik operasyon onay talebi kaydeder.
 */
export async function insertOperationRequest(
  req: OperationRequest,
  role: UserRole
): Promise<{ success: boolean; error?: string }> {
  try {
    const sb = getSupabaseClient(role);
    const { error } = await sb.from('operation_requests').insert({
      id: req.id,
      type: req.type,
      status: req.status,
      product_id: req.productId,
      product_sku: req.productSku,
      product_name: req.productName,
      product_unit: req.productUnit,
      lot_number: req.lotNumber,
      amount: req.amount,
      source_shelf: req.sourceShelf,
      target_shelf: req.targetShelf,
      expiry_date: req.expiryDate || null,
      allocations: req.allocations || null,
      note: req.note,
      requested_by_id: req.requestedById,
      requested_by_name: req.requestedByName,
      requested_by_code: req.requestedByCode,
      requested_by_role: req.requestedByRole,
    });
    if (error) {
      console.warn('Supabase operation_requests insert warning:', error.message);
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    console.warn('Supabase operation_requests insert exception:', err?.message || err);
    return { success: false, error: err?.message || String(err) };
  }
}

/**
 * Supabase'de bir operasyon talebinin onay/red durumunu günceller.
 */
export async function updateOperationRequestStatus(
  reqId: string,
  updates: {
    status: 'BEKLEMEDE' | 'ONAYLANDI' | 'REDDEDİLDİ';
    reviewedById?: string;
    reviewedByName?: string;
    reviewedByRole?: UserRole;
    reviewNote?: string;
  },
  role: UserRole
): Promise<{ success: boolean; error?: string }> {
  try {
    const sb = getSupabaseClient(role);
    const isReopening = updates.status === 'BEKLEMEDE';
    const { error } = await sb
      .from('operation_requests')
      .update({
        status: updates.status,
        reviewed_by_id: isReopening ? null : updates.reviewedById || null,
        reviewed_by_name: isReopening ? null : updates.reviewedByName || null,
        reviewed_by_role: isReopening ? null : updates.reviewedByRole || null,
        reviewed_at: isReopening ? null : new Date().toISOString(),
        review_note: updates.reviewNote || null,
      })
      .eq('id', reqId);
    if (error) {
      console.warn('Supabase operation_requests update warning:', error.message);
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    console.warn('Supabase operation_requests update exception:', err?.message || err);
    return { success: false, error: err?.message || String(err) };
  }
}

/**
 * Admin: Depo Personeli veya Depo Sorumlusu için Supabase Auth log-in hesabı oluşturur.
 */
export async function adminCreateStaffAccount(params: {
  email: string;
  password: string;
  name: string;
  employeeCode: string;
  role: UserRole;
  assignedZone: string;
}) {
  const client = getSupabaseClient('Admin');
  const { data, error } = await client.rpc('admin_create_staff_account', {
    p_email: params.email,
    p_password: params.password,
    p_name: params.name,
    p_employee_code: params.employeeCode,
    p_role: params.role,
    p_assigned_zone: params.assignedZone,
  });

  if (error) throw error;
  return data;
}

/**
 * Admin: Personelin log-in şifresini sıfırlar.
 */
export async function adminResetStaffPassword(authUserId: string, newPassword: string) {
  const client = getSupabaseClient('Admin');
  const { data, error } = await client.rpc('admin_reset_staff_password', {
    p_auth_user_id: authUserId,
    p_new_password: newPassword,
  });

  if (error) throw error;
  return data;
}

/**
 * Admin: Personeli ve log-in hesabını siler.
 */
export async function adminDeleteStaff(warehouseUserId: string) {
  const client = getSupabaseClient('Admin');
  const { data, error } = await client.rpc('admin_delete_staff', {
    p_warehouse_user_id: warehouseUserId,
  });

  if (error) throw error;
  return data;
}

/**
 * Ürün fotoğrafını Supabase Storage 'product-images' bucket'ına yükler.
 * Storage bucket henüz oluşturulmamışsa veya erişim kısıtlıysa Data URL (base64) yedeği döner.
 */
export async function uploadProductImage(file: File, role: UserRole = 'Depo Sorumlusu'): Promise<{ url: string; isStorage: boolean; error?: string }> {
  const client = getSupabaseClient(role);
  const fileExt = file.name.split('.').pop() || 'jpg';
  const cleanExt = fileExt.toLowerCase().replace(/[^a-z0-9]/g, '');
  const fileName = `prod_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${cleanExt}`;
  const filePath = `products/${fileName}`;

  try {
    const { data, error } = await client.storage
      .from('product-images')
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: true,
        contentType: file.type || 'image/jpeg',
      });

    if (!error && data?.path) {
      const { data: publicData } = client.storage
        .from('product-images')
        .getPublicUrl(data.path);

      if (publicData?.publicUrl) {
        return { url: publicData.publicUrl, isStorage: true };
      }
    }

    if (error) {
      console.warn('Supabase storage upload error, fallback to Data URL:', error.message);
    }
  } catch (err: any) {
    console.warn('Supabase storage exception, fallback to Data URL:', err?.message);
  }

  // Fallback: Local Base64 Data URL
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({ url: reader.result as string, isStorage: false });
    };
    reader.onerror = () => {
      resolve({ url: '', isStorage: false, error: 'Fotoğraf okunamadı.' });
    };
    reader.readAsDataURL(file);
  });
}



