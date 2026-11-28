'use client';

import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Package,
  Calendar,
  MapPin,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  ClipboardCheck,
  Lock,
  ShieldAlert,
  ShieldCheck,
  AlertCircle,
  Image as ImageIcon,
  Maximize2,
  X,
  Clock,
  Send,
} from 'lucide-react';
import {
  Product,
  UserRole,
  ShelfLocation,
  SystemRules,
  WarehouseUser,
  OperationRequest,
  isProductCriticalStock,
  getTotalStockInCartons,
  getProductDisposalDays,
  getServingLabel,
} from '../data/mockData';
import { BarcodeScannerCard } from './BarcodeScannerCard';

export type ActiveOperationMode =
  | 'SORGULAMA'
  | 'STOK_GİRİŞİ'
  | 'STOK_ÇIKIŞI'
  | 'TRANSFER'
  | 'SAYIM_DÜZELTME';

interface OperationStepViewProps {
  mode: ActiveOperationMode;
  products: Product[];
  shelves: ShelfLocation[];
  systemRules: SystemRules;
  selectedProduct: Product | null;
  initialLot?: string | null;
  onSelectProduct: (product: Product | null) => void;
  currentRole: UserRole;
  currentUser?: WarehouseUser | null;
  operationRequests?: OperationRequest[];
  onOpenApprovals?: () => void;
  isOnline: boolean;
  onBackHome: () => void;
  onSwitchMode: (newMode: ActiveOperationMode) => void;
  onExecuteTransaction: (params: {
    type: 'STOK_GİRİŞİ' | 'STOK_ÇIKIŞI' | 'TRANSFER' | 'SAYIM_DÜZELTME';
    lotNumber: string;
    amount: number;
    sourceShelf: string;
    targetShelf: string;
    note: string;
    expiryDate?: string;
    allocations?: Array<{
      lotNumber: string;
      amount: number;
      sourceShelf: string;
      expiryDate?: string;
    }>;
  }) => { success: boolean; error?: string; isPendingApproval?: boolean; requestId?: string };
}

const MODE_META: Record<
  ActiveOperationMode,
  { title: string; subtitle: string; badgeClass: string; btnClass: string }
> = {
  SORGULAMA: {
    title: 'Barkod & Stok Konum Sorgulama',
    subtitle: 'Ürünün barkodunu okutarak parti bakiyelerini, SKT ve raf konumunu inceleyin.',
    badgeClass: 'text-teal-800 bg-teal-50 border-teal-200',
    btnClass: 'bg-teal-700 hover:bg-teal-800 text-white',
  },
  STOK_GİRİŞİ: {
    title: 'Stok Girişi (Mal Kabul)',
    subtitle: 'Depoya yeni gelen ürünleri parti (lot) numarası, SKT ve hedef raf ile kaydedin.',
    badgeClass: 'text-blue-800 bg-blue-50 border-blue-200',
    btnClass: 'bg-blue-600 hover:bg-blue-700 text-white',
  },
  STOK_ÇIKIŞI: {
    title: 'Stok Çıkışı (FEFO Sevkiyat)',
    subtitle: 'Son kullanma tarihi en yakın olan partiden (FEFO kuralı) sevkiyat çıkışı yapın.',
    badgeClass: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    btnClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
  TRANSFER: {
    title: 'Depo / Raf Transferi',
    subtitle: 'Seçili partiyi mevcut raftan başka bir rafa veya Karantina alanına aktarın.',
    badgeClass: 'text-indigo-800 bg-indigo-50 border-indigo-200',
    btnClass: 'bg-indigo-600 hover:bg-indigo-700 text-white',
  },
  SAYIM_DÜZELTME: {
    title: 'Sayım & Stok Farkı Düzeltme',
    subtitle: 'Fiziksel raf sayımı ile sistemdeki stok miktarını eşitleyin (Sorumlu / Admin Yetkisi).',
    badgeClass: 'text-amber-800 bg-amber-50 border-amber-200',
    btnClass: 'bg-amber-600 hover:bg-amber-700 text-white',
  },
};

export const OperationStepView: React.FC<OperationStepViewProps> = ({
  mode,
  products,
  shelves,
  systemRules,
  selectedProduct,
  initialLot,
  onSelectProduct,
  currentRole,
  currentUser,
  operationRequests = [],
  onOpenApprovals,
  isOnline,
  onBackHome,
  onSwitchMode,
  onExecuteTransaction,
}) => {
  const activeShelves = shelves.filter((s) => s.isActive);
  const [selectedLot, setSelectedLot] = useState<string>('');
  const [amount, setAmount] = useState<number>(1);
  const [targetShelf, setTargetShelf] = useState<string>(
    activeShelves[0]?.code || ''
  );
  const [entryLotNumber, setEntryLotNumber] = useState<string>('');
  const [entryExpiryDate, setEntryExpiryDate] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [unmatchedBarcode, setUnmatchedBarcode] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<{
    title: string;
    message: string;
    canRedirectQuarantine?: boolean;
  } | null>(null);
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);

  const meta = MODE_META[mode];

  const today = new Date('2026-11-22');
  const getDaysUntilExpiry = (expiryDate: string) =>
    Math.ceil((new Date(expiryDate).getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  const productExpiryThreshold = selectedProduct
    ? getProductDisposalDays(selectedProduct, systemRules.minExpiryDaysForExit)
    : systemRules.minExpiryDaysForExit;

  // FEFO eligible batches for automatic multi-batch exit (valid SKT, not quarantined, qty > 0)
  const eligibleFefoBatches = selectedProduct
    ? [...selectedProduct.batches]
        .filter(
          (b) =>
            b.quantity > 0 &&
            !b.isQuarantine &&
            !b.shelfLocation.includes('KARANTINA') &&
            getDaysUntilExpiry(b.expiryDate) > productExpiryThreshold
        )
        .sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime())
    : [];

  // Çıkış modunda sadece satışa/sevkiyata uygun lotlar gösterilir (SKT geçmiş, SKT+30 veya karantina lotları filtrelenir)
  const displayedBatches = mode === 'STOK_ÇIKIŞI'
    ? eligibleFefoBatches
    : selectedProduct?.batches || [];

  const fefoBatch = selectedProduct
    ? (mode === 'STOK_ÇIKIŞI' && eligibleFefoBatches.length > 0
        ? eligibleFefoBatches[0]
        : [...selectedProduct.batches].sort(
            (a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime()
          )[0] || null)
    : null;

  // Auto-select earliest expiring batch (FEFO) when product changes
  useEffect(() => {
    setUnmatchedBarcode(null);
    setValidationError(null);
    setSuccessBanner(null);
    if (selectedProduct && selectedProduct.batches.length > 0) {
      if (mode === 'STOK_ÇIKIŞI') {
        const eligible = [...selectedProduct.batches]
          .filter(
            (b) =>
              b.quantity > 0 &&
              !b.isQuarantine &&
              !b.shelfLocation.includes('KARANTINA') &&
              getDaysUntilExpiry(b.expiryDate) > productExpiryThreshold
          )
          .sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime());
        setSelectedLot(eligible[0]?.lotNumber || '');
      } else {
        if (initialLot && selectedProduct.batches.some((b) => b.lotNumber === initialLot)) {
          setSelectedLot(initialLot);
        } else {
          const sorted = [...selectedProduct.batches].sort(
            (a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime()
          );
          setSelectedLot(sorted[0].lotNumber);
        }
      }
    } else {
      setSelectedLot('');
    }
  }, [selectedProduct?.id, initialLot, mode, productExpiryThreshold]);

  const activeBatch =
    (mode === 'STOK_ÇIKIŞI' ? eligibleFefoBatches : selectedProduct?.batches)?.find(
      (b) => b.lotNumber === selectedLot
    ) || (mode === 'STOK_ÇIKIŞI' ? eligibleFefoBatches[0] : selectedProduct?.batches[0]);

  const isActiveBatchQuarantined = Boolean(
    activeBatch &&
      (activeBatch.isQuarantine || activeBatch.shelfLocation.toUpperCase().includes('KARANTINA'))
  );

  // Karantinadaki partiler yalnızca diğer Karantina raflarına taşınabilir (diğer depo/raf seçenekleri sunulmaz)
  const availableShelves = (() => {
    if (!selectedProduct) return activeShelves;
    if (mode === 'TRANSFER') {
      if (isActiveBatchQuarantined) {
        const quarantineShelves = activeShelves.filter(
          (s) => s.zone === 'KARANTINA' || s.code.toUpperCase().includes('KARANTINA')
        );
        const otherQuarantineShelves = quarantineShelves.filter(
          (s) => s.code !== activeBatch?.shelfLocation
        );
        return otherQuarantineShelves.length > 0 ? otherQuarantineShelves : quarantineShelves;
      }
      return activeShelves.filter(
        (s) => s.zone === selectedProduct.zone || s.zone === 'KARANTINA'
      );
    }
    return activeShelves.filter((s) => s.zone === selectedProduct.zone);
  })();

  // Auto-sync targetShelf when product, mode, activeBatch quarantine state or shelves change
  useEffect(() => {
    if (
      availableShelves.length > 0 &&
      !availableShelves.some((s) => s.code === targetShelf)
    ) {
      setTargetShelf(availableShelves[0].code);
    } else if (availableShelves.length === 0 && targetShelf) {
      setTargetShelf('');
    }
  }, [
    selectedProduct?.id,
    selectedProduct?.zone,
    mode,
    shelves,
    activeBatch?.lotNumber,
    activeBatch?.shelfLocation,
    isActiveBatchQuarantined,
  ]);

  const expDate = new Date(activeBatch?.expiryDate || '2027-01-01');
  const diffDays = activeBatch
    ? Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
    : 9999;

  const totalEligibleFefoStock = eligibleFefoBatches.reduce((sum, b) => sum + b.quantity, 0);

  const fefoAllocations = React.useMemo(() => {
    if (mode !== 'STOK_ÇIKIŞI' || !selectedProduct || amount <= 0 || amount > totalEligibleFefoStock) {
      return [];
    }
    let remaining = amount;
    const plan: Array<{
      lotNumber: string;
      amount: number;
      sourceShelf: string;
      expiryDate: string;
    }> = [];
    for (const batch of eligibleFefoBatches) {
      if (remaining <= 0) break;
      const take = Math.min(batch.quantity, remaining);
      if (take > 0) {
        plan.push({
          lotNumber: batch.lotNumber,
          amount: take,
          sourceShelf: batch.shelfLocation,
          expiryDate: batch.expiryDate,
        });
        remaining -= take;
      }
    }
    return plan;
  }, [mode, selectedProduct, amount, totalEligibleFefoStock, eligibleFefoBatches]);

  const fefoAllocationMap = new Map(fefoAllocations.map((a) => [a.lotNumber, a.amount]));

  // Hiyerarşik Onay & Ürün Çıkış Kilidi Kontrolü
  const pendingExitLock = selectedProduct
    ? operationRequests.find(
        (r) =>
          r.status === 'BEKLEMEDE' &&
          r.type === 'STOK_ÇIKIŞI' &&
          r.productId === selectedProduct.id
      ) || null
    : null;

  const isLockedForCurrentWorker =
    currentRole === 'Depo Çalışanı' &&
    pendingExitLock !== null &&
    pendingExitLock.requestedById !== currentUser?.id;

  const isOwnPendingExit =
    currentRole === 'Depo Çalışanı' &&
    pendingExitLock !== null &&
    pendingExitLock.requestedById === currentUser?.id;

  const isWorkerApprovalMode =
    currentRole === 'Depo Çalışanı' &&
    (mode === 'STOK_GİRİŞİ' || mode === 'STOK_ÇIKIŞI' || mode === 'TRANSFER');

  // RBAC Check for SAYIM_DÜZELTME: If Depo Çalışanı opens it, show clean full-view Unauthorized Screen
  if (mode === 'SAYIM_DÜZELTME' && currentRole === 'Depo Çalışanı') {
    return (
      <div className="max-w-2xl mx-auto my-8 p-8 bg-white border-2 border-rose-200 rounded-2xl shadow-sm text-center space-y-6">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200 font-mono">
            <Lock className="w-3.5 h-3.5" />
            Yetkisiz İşlem • Sayım &amp; Stok Eşitleme
          </span>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
            Sayım Farkı Düzeltme Yetkiniz Bulunmamaktadır
          </h2>
          <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
            Fiziksel raf sayımı sonrasında sistem stok bakiyesini doğrudan değiştirme işlemi yalnızca{' '}
            <strong className="text-slate-900">Depo Sorumlusu</strong> veya{' '}
            <strong className="text-slate-900">Admin</strong> yetkisiyle gerçekleştirilebilir.
          </p>
        </div>

        <div className="flex items-center justify-center pt-2">
          <button
            type="button"
            onClick={onBackHome}
            className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold transition-all cursor-pointer flex items-center justify-center gap-2 shadow-xs"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Ana Ekrana Dön</span>
          </button>
        </div>
      </div>
    );
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setSuccessBanner(null);

    if (!selectedProduct) return;
    if (isSubmitting) return;

    if (isLockedForCurrentWorker && pendingExitLock) {
      setValidationError({
        title: 'Ürün İşleme Kilitli (Bekleyen Çıkış Talebi)',
        message: `Bu ürün için ${pendingExitLock.requestedByName} (${pendingExitLock.requestedByCode}) tarafından gönderilmiş ve Depo Sorumlusu onayını bekleyen bir ürün çıkışı talebi (#${pendingExitLock.id}) bulunmaktadır. Onay süreci tamamlanmadan başka bir depo çalışanı bu ürün üzerinde işlem yapamaz.`,
      });
      return;
    }

    if (isOwnPendingExit && pendingExitLock && mode === 'STOK_ÇIKIŞI') {
      setValidationError({
        title: 'Bekleyen Çıkış Talebiniz Bulunuyor',
        message: `Bu ürün için zaten onay bekleyen bir ürün çıkışı talebiniz (#${pendingExitLock.id}, ${pendingExitLock.amount} Koli) bulunmaktadır. Depo Sorumlusu onay veya ret vermeden yeni bir çıkış talebi gönderemezsiniz.`,
      });
      return;
    }

    if (mode === 'STOK_GİRİŞİ') {
      if (!entryLotNumber.trim()) {
        setValidationError({
          title: 'Parti (Lot) Numarası Zorunludur',
          message: 'Mal kabul stok girişinde parti (lot) numarası girilmesi gerekmektedir.',
        });
        return;
      }
      if (!entryExpiryDate) {
        setValidationError({
          title: 'Son Kullanma Tarihi (SKT) Zorunludur',
          message: 'FEFO kuralı ve gıda güvenliği takibi için son kullanma tarihi seçilmelidir.',
        });
        return;
      }
      if (!targetShelf) {
        setValidationError({
          title: 'Hedef Raf Seçilmedi',
          message: 'Lütfen ürünün yerleştirileceği hedef raf konumunu seçiniz.',
        });
        return;
      }
    } else if (mode === 'STOK_ÇIKIŞI') {
      if (selectedProduct.batches.length === 0) {
        setValidationError({
          title: 'İşlem Yapılacak Parti Bulunamadı',
          message: 'Bu ürünün henüz kayıtlı bir stok partisi bulunmamaktadır. Önce "Stok Girişi (Mal Kabul)" işlemi yapınız.',
        });
        return;
      }

      if (eligibleFefoBatches.length === 0) {
        const expiringBatches = selectedProduct.batches.filter(
          (b) =>
            b.quantity > 0 &&
            !b.isQuarantine &&
            !b.shelfLocation.includes('KARANTINA') &&
            getDaysUntilExpiry(b.expiryDate) <= productExpiryThreshold
        );
        if (expiringBatches.length > 0) {
          const earliest = [...expiringBatches].sort(
            (a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime()
          )[0];
          const earliestDays = getDaysUntilExpiry(earliest.expiryDate);
          setValidationError({
            title: `SKT İmha / Karantina Kısıtı (< ${productExpiryThreshold} Gün)`,
            message: `Bu ürün ${selectedProduct.servingsPerUnit} ${getServingLabel(selectedProduct.form)} içerdiği için SKT'ye ${productExpiryThreshold} gün kala imhaya/karantinaya ayrılır. Mevcut parti (${earliest.lotNumber}, SKT: ${earliest.expiryDate}, kalan ${earliestDays} gün) normal sevkiyata kapalıdır.`,
            canRedirectQuarantine: true,
          });
          return;
        }

        const quarantinedStock = selectedProduct.batches
          .filter((b) => b.quantity > 0 && (b.isQuarantine || b.shelfLocation.includes('KARANTINA')))
          .reduce((sum, b) => sum + b.quantity, 0);

        if (quarantinedStock > 0) {
          setValidationError({
            title: 'Karantina Stoku Sevkiyat Kısıtı',
            message: `Bu ürünün mevcut ${quarantinedStock} ${selectedProduct.unit} stoku Karantina bölgesinde bulunduğu için sevkiyat çıkışı yapılamaz.`,
          });
          return;
        }

        setValidationError({
          title: 'Yetersiz Stok',
          message: 'Bu ürün için sevkiyata uygun kullanılabilir stok bulunmamaktadır.',
        });
        return;
      }

      if (amount > totalEligibleFefoStock) {
        setValidationError({
          title: 'Yetersiz Stok (Negatif Stok Koruması)',
          message: `SKT ve depo kurallarına uygun tüm partilerde toplam ${totalEligibleFefoStock} Koli kullanılabilir stok bulunmaktadır. Talep edilen ${amount} Koli çıkış işlemi gerçekleştirilemez.`,
        });
        return;
      }
    } else {
      if (!activeBatch) {
        setValidationError({
          title: 'İşlem Yapılacak Parti Bulunamadı',
          message: 'Bu ürünün henüz kayıtlı bir stok partisi bulunmamaktadır. Önce "Stok Girişi (Mal Kabul)" işlemi yapınız.',
        });
        return;
      }
    }

    if (mode === 'TRANSFER' && isActiveBatchQuarantined && !targetShelf.toUpperCase().includes('KARANTINA')) {
      setValidationError({
        title: 'Karantina Transfer Kısıtı',
        message:
          'Karantinada bulunan partiler yalnızca diğer Karantina raflarına taşınabilir. Diğer depo veya aktif raflara aktarım yapılamaz.',
      });
      return;
    }

    if (mode === 'SAYIM_DÜZELTME' && systemRules.requireCountNote && !note.trim()) {
      setValidationError({
        title: 'Sayım Farkı Açıklaması Zorunludur',
        message:
          'Fiziksel sayım düzeltmelerinde denetim izi için fark gerekçesini (örn. hasarlı ambalaj, sayım farkı vb.) açıklama alanına yazmanız gerekmektedir.',
      });
      return;
    }

    setIsSubmitting(true);

    if (mode === 'STOK_ÇIKIŞI') {
      const lotSummary = fefoAllocations
        .map((a) => `${a.lotNumber}: ${a.amount} Koli`)
        .join(', ');

      const res = onExecuteTransaction({
        type: 'STOK_ÇIKIŞI',
        lotNumber: fefoAllocations.map((a) => a.lotNumber).join(', '),
        amount: Number(amount),
        sourceShelf: fefoAllocations[0]?.sourceShelf || 'DEPO',
        targetShelf: 'SEVKİYAT_ÇIKIŞ',
        note:
          note.trim() ||
          (isOnline ? `${meta.title} işlemi tamamlandı.` : 'Çevrimdışı saha kuyruğu kaydı'),
        expiryDate: fefoAllocations[0]?.expiryDate,
        allocations: fefoAllocations,
      });

      if (res.success) {
        if (res.isPendingApproval) {
          setSuccessBanner(
            `${selectedProduct.name} için toplam ${amount} Koli ürün çıkışı onay isteği (${res.requestId}) Depo Sorumlusuna gönderildi. Onay alınana kadar bu ürün diğer depo çalışanlarının işlemlerine kilitlenmiştir.`
          );
        } else {
          setSuccessBanner(
            `${selectedProduct.name} için toplam ${amount} Koli FEFO çıkışı tamamlandı (${lotSummary}).`
          );
        }
        setNote('');
      } else if (res.error) {
        setValidationError({
          title: 'İşlem Gerçekleştirilemedi',
          message: res.error,
        });
      }

      setTimeout(() => {
        setIsSubmitting(false);
      }, 600);
      return;
    }

    const executedLotNumber = mode === 'STOK_GİRİŞİ' ? entryLotNumber.trim().toUpperCase() : (activeBatch?.lotNumber || '');

    const res = onExecuteTransaction({
      type: mode === 'SORGULAMA' ? 'STOK_ÇIKIŞI' : mode,
      lotNumber: executedLotNumber,
      amount: Number(amount),
      sourceShelf: mode === 'STOK_GİRİŞİ' ? 'MAL_KABUL' : (activeBatch?.shelfLocation || 'DEPO'),
      targetShelf:
        mode === 'STOK_GİRİŞİ' || mode === 'TRANSFER'
          ? targetShelf
          : (activeBatch?.shelfLocation || targetShelf),
      note:
        note.trim() ||
        (isOnline ? `${meta.title} işlemi tamamlandı.` : 'Çevrimdışı saha kuyruğu kaydı'),
      expiryDate: mode === 'STOK_GİRİŞİ' ? entryExpiryDate : activeBatch?.expiryDate,
    });

    if (res.success) {
      if (res.isPendingApproval) {
        setSuccessBanner(
          `${selectedProduct.name} (${executedLotNumber}) için ${amount} Koli ${meta.title} onay isteği (${res.requestId}) Depo Sorumlusuna gönderildi. Onay verildiğinde işlem gerçekleşecektir.`
        );
      } else {
        setSuccessBanner(
          `${selectedProduct.name} (${executedLotNumber}) için ${amount} Koli işlem başarıyla kaydedildi.`
        );
      }
      setNote('');
      if (mode === 'STOK_GİRİŞİ') {
        setEntryLotNumber('');
        setEntryExpiryDate('');
      }
    } else if (res.error) {
      setValidationError({
        title: 'İşlem Gerçekleştirilemedi',
        message: res.error,
      });
    }

    setTimeout(() => {
      setIsSubmitting(false);
    }, 600);
  };

  const totalStock = selectedProduct
    ? selectedProduct.batches.reduce((sum, b) => sum + b.quantity, 0)
    : 0;
  const totalCartons = selectedProduct ? getTotalStockInCartons(selectedProduct) : 0;
  const isCritical = selectedProduct ? isProductCriticalStock(selectedProduct) : false;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Top Bar: Back Button & Mode Info */}
      <div className="w-full bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="flex items-center gap-1.5 px-3 py-2 sm:px-3.5 sm:py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs sm:text-sm font-semibold transition-all cursor-pointer shrink-0 active:scale-95"
          >
            <ArrowLeft className="w-4 h-4 text-teal-700" />
            <span>Ana Ekran</span>
          </button>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">{meta.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5 line-clamp-1 sm:line-clamp-none">{meta.subtitle}</p>
          </div>
        </div>

        <span
          className={`self-start sm:self-auto px-2.5 py-1 sm:px-3 sm:py-1 rounded-lg text-xs font-semibold border shrink-0 ${meta.badgeClass}`}
        >
          Rol: {currentRole}
        </span>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        {/* Left 5 Cols: Barcode Camera & Search */}
        <div className="lg:col-span-5">
          <BarcodeScannerCard
            products={products}
            selectedProduct={selectedProduct}
            onSelectProduct={(p) => {
              setUnmatchedBarcode(null);
              setValidationError(null);
              setSuccessBanner(null);
              onSelectProduct(p);
            }}
            onUnmatchedBarcode={(code) => setUnmatchedBarcode(code)}
          />
        </div>

        {/* Right 7 Cols: Matched Product Card & Focused Operational Form */}
        <div className="lg:col-span-7 flex flex-col gap-4 sm:gap-5">
          {unmatchedBarcode ? (
            <div className="w-full bg-white border-2 border-amber-200 rounded-2xl p-5 sm:p-8 flex flex-col items-center text-center shadow-2xs">
              <div className="w-12 sm:w-14 h-12 sm:h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mb-3 text-amber-600">
                <AlertTriangle className="w-6 sm:w-7 h-6 sm:h-7" />
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 mb-2">
                Katalog Eşleşmesi Bulunamadı
              </span>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-1">
                Okutulan Barkod Sistemde Kayıtlı Değil
              </h3>
              <p className="text-xs text-slate-500 font-mono mb-3">
                Aranan Kod: <strong className="text-amber-700">{unmatchedBarcode}</strong>
              </p>
              <p className="text-xs text-slate-600 max-w-md mb-5 leading-relaxed">
                Bu barkoda ait ürün kartı bulunamadı. Yeni bir ürünse Sistem Yöneticisi (Admin) panelinden yeni ürün kartı açılmalıdır.
              </p>
              <button
                type="button"
                onClick={() => setUnmatchedBarcode(null)}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
              >
                Tekrar Sorgula
              </button>
            </div>
          ) : !selectedProduct ? (
            <div className="w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 flex flex-col items-center justify-center text-center min-h-[260px] sm:min-h-[340px] shadow-2xs">
              <div className="w-14 h-14 rounded-2xl bg-teal-50 border border-teal-200 flex items-center justify-center mb-3 text-teal-700 shadow-2xs">
                <Package className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-800 mb-1">
                İşlem Yapılacak Ürünü Seçin
              </h3>
              <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
                Kamera ile barkod taratın, barkod/SKU arayın veya sol paneldeki <strong className="text-teal-700">Hızlı Seçim</strong> listesinden bir ürüne tıklayın.
              </p>
            </div>
          ) : (
            <>
              {/* Matched Product & Batches Card */}
              <div className="w-full bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs space-y-4 sm:space-y-5">
                {/* Top Match Status & Stock Badge */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 sm:pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-teal-50 text-teal-700 border border-teal-200">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-bold text-teal-800 uppercase tracking-wider">
                      Aktif Ürün Kartı
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectProduct(null)}
                      className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold text-slate-500 hover:text-rose-700 bg-slate-100 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 transition-colors cursor-pointer"
                      title="Ürün seçimini sıfırla ve farklı ürün okut"
                    >
                      <X className="w-3 h-3" />
                      <span>Seçimi Temizle</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {pendingExitLock && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-bold bg-rose-50 text-rose-800 border border-rose-300">
                        <Lock className="w-3 h-3" />
                        Çıkış Onayı Bekliyor
                      </span>
                    )}
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-bold border ${
                        isCritical
                          ? 'bg-amber-50 text-amber-800 border-amber-300'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      {isCritical
                        ? `Kritik (${totalStock} Koli / Eşik: ${selectedProduct.minCriticalStock} Koli)`
                        : `Stok: ${totalStock} Koli`}
                    </span>
                  </div>
                </div>

                {/* Product Photo & Details Banner */}
                <div className="flex flex-col sm:flex-row gap-4 items-start pt-1">
                  {/* Photo Container */}
                  <div className="relative group shrink-0 self-center sm:self-start">
                    {selectedProduct.imageUrl ? (
                      <div
                        onClick={() => setIsImageModalOpen(true)}
                        className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-2 border-teal-200 bg-white shadow-2xs cursor-pointer transition-transform hover:scale-102 flex items-center justify-center p-1"
                        title="Fotoğrafı büyütmek için tıklayın"
                      >
                        <img
                          src={selectedProduct.imageUrl}
                          alt={selectedProduct.name}
                          className="w-full h-full object-contain rounded-xl"
                        />
                        <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center rounded-xl text-white">
                          <Maximize2 className="w-5 h-5 drop-shadow" />
                        </div>
                      </div>
                    ) : (
                      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 flex flex-col items-center justify-center text-slate-400 p-2 text-center">
                        <Package className="w-6 h-6 mb-1 text-slate-300" />
                        <span className="text-[10px] text-slate-400 font-medium">Fotoğraf Yok</span>
                      </div>
                    )}
                  </div>

                  {/* Product Name & Key Details */}
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs">
                      <span className="font-mono font-bold text-teal-800 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                        {selectedProduct.sku}
                      </span>
                      <span className="text-slate-500 font-medium">{selectedProduct.category}</span>
                      <span className="text-slate-300">•</span>
                      <span className="font-mono text-slate-600 text-[11px] sm:text-xs">
                        EAN: {selectedProduct.barcode}
                      </span>
                      {selectedProduct.imageUrl && (
                        <span className="text-[10px] font-semibold text-teal-700 bg-teal-50 border border-teal-200 px-1.5 py-0.2 rounded inline-flex items-center gap-1">
                          <ImageIcon className="w-3 h-3" />
                          Fotoğraflı Ürün
                        </span>
                      )}
                    </div>

                    <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
                      {selectedProduct.name}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500">
                      {selectedProduct.subtitle} — <span className="text-slate-600 font-medium">{selectedProduct.storageCondition}</span>
                    </p>
                  </div>
                </div>

                {/* Batches / Lot Breakdown */}
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">
                      Parti (Lot &amp; SKT) Dağılımı:
                    </span>
                    <span className="text-[11px] text-slate-500 hidden sm:inline">
                      {mode === 'STOK_ÇIKIŞI'
                        ? 'FEFO kuralına göre otomatik tahsis edilir'
                        : 'İşlem yapmak istediğiniz partiye tıklayın'}
                    </span>
                  </div>

                  {displayedBatches.length === 0 ? (
                    <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-800 text-xs flex items-center gap-2.5">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                      <div>
                        <p className="font-semibold text-rose-900">Çıkışa Uygun Stok Partisi Bulunamadı</p>
                        <p className="text-[11px] text-rose-700">Mevcut partiler SKT kısıtı (&lt; {productExpiryThreshold} gün) veya karantina nedeniyle sevkiyata kapalıdır.</p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                      {displayedBatches.map((b) => {
                        const isExitMode = mode === 'STOK_ÇIKIŞI';
                        const allocatedAmount = isExitMode ? fefoAllocationMap.get(b.lotNumber) || 0 : 0;
                        const isSelected = isExitMode ? allocatedAmount > 0 : b.lotNumber === selectedLot;
                        const isFefo = fefoBatch?.lotNumber === b.lotNumber;
                        const batchDays = getDaysUntilExpiry(b.expiryDate);
                        const isExpiring = batchDays <= productExpiryThreshold;
                        const isQuarantined =
                          b.isQuarantine || b.shelfLocation.toUpperCase().includes('KARANTINA');

                        return (
                          <div
                            key={b.batchId}
                            onClick={() => {
                              if (isExitMode) return;
                              setSelectedLot(b.lotNumber);
                              setValidationError(null);
                            }}
                            className={`p-3 sm:p-3.5 rounded-xl border-2 transition-all flex items-center justify-between gap-2 ${
                              isExitMode ? 'cursor-default' : 'cursor-pointer active:scale-[0.99]'
                            } ${
                              isSelected
                                ? isExitMode
                                  ? 'bg-emerald-50/60 border-emerald-600 shadow-xs'
                                  : 'bg-teal-50/50 border-teal-700 shadow-xs'
                                : isExitMode
                                ? 'bg-slate-50/80 border-slate-200'
                                : 'bg-slate-50/80 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-xs sm:text-sm font-bold text-slate-900">
                                  {b.lotNumber}
                                </span>
                                {isFefo && !isExpiring && !isQuarantined && (
                                  <span className="text-[10px] sm:text-[11px] font-bold bg-teal-700 text-white px-1.5 py-0.5 rounded">
                                    FEFO
                                  </span>
                                )}
                                {isExitMode && allocatedAmount > 0 && (
                                  <span className="text-[10px] sm:text-[11px] font-bold bg-emerald-700 text-white px-1.5 py-0.5 rounded font-mono">
                                    -{allocatedAmount} {selectedProduct.unit}
                                  </span>
                                )}
                                {isExpiring && (
                                  <span className="text-[10px] sm:text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-300 px-1.5 py-0.5 rounded">
                                    SKT {batchDays}g
                                  </span>
                                )}
                                {isQuarantined && (
                                  <span className="text-[10px] sm:text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300 px-1.5 py-0.5 rounded">
                                    Karantina
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] sm:text-xs text-slate-600 flex items-center gap-1.5 font-mono">
                                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span>SKT: {b.expiryDate}</span>
                              </div>
                              <div className="text-[11px] sm:text-xs text-slate-600 flex items-center gap-1.5 font-mono">
                                <MapPin className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                                <span className="truncate">{b.shelfLocation}</span>
                              </div>
                            </div>

                            <div className="text-right shrink-0">
                              <span className="text-base sm:text-lg font-bold font-mono text-teal-800 block">
                                {b.quantity}
                              </span>
                              <span className="text-[11px] text-slate-500">{selectedProduct.unit}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Quick Transition Buttons in SORGULAMA Mode */}
                {mode === 'SORGULAMA' && (
                  <div className="pt-3.5 border-t border-slate-100 space-y-2.5">
                    {isLockedForCurrentWorker && pendingExitLock ? (
                      <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-2.5">
                        <Lock className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <div className="text-xs leading-relaxed">
                          <strong className="block text-rose-900 mb-0.5">
                            Ürün İşleme Kilitli ({pendingExitLock.id})
                          </strong>
                          {pendingExitLock.requestedByName} ({pendingExitLock.requestedByCode}) bu ürün için{' '}
                          <strong>{pendingExitLock.amount} Koli</strong> çıkış onayı istedi. Depo Sorumlusu onay veya ret vermeden başka bir depo çalışanı bu ürün üzerinde işlem yapamaz.
                        </div>
                      </div>
                    ) : (
                      <>
                        <span className="text-xs font-semibold text-slate-500 block">
                          Bu ürünle hızlı işlem başlat:
                        </span>
                        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar sm:flex-wrap">
                          <button
                            type="button"
                            onClick={() => onSwitchMode('STOK_GİRİŞİ')}
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-semibold cursor-pointer shrink-0"
                          >
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                            <span>Stok Girişi</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSwitchMode('STOK_ÇIKIŞI')}
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold cursor-pointer shrink-0"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                            <span>FEFO Çıkış</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSwitchMode('TRANSFER')}
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-semibold cursor-pointer shrink-0"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                            <span>Raf Transferi</span>
                          </button>
                          {(currentRole === 'Depo Sorumlusu' || currentRole === 'Admin') && (
                            <button
                              type="button"
                              onClick={() => onSwitchMode('SAYIM_DÜZELTME')}
                              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold cursor-pointer shrink-0"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                              <span>Sayım Düzeltme</span>
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Operational Form (When mode is NOT SORGULAMA) */}
              {mode !== 'SORGULAMA' && (
                <div className="w-full bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs">
                  {isLockedForCurrentWorker && pendingExitLock ? (
                    <div className="py-6 px-4 text-center space-y-4">
                      <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                        <Lock className="w-7 h-7" />
                      </div>
                      <div className="space-y-1.5 max-w-lg mx-auto">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          Aktif Çıkış Kilidi • {pendingExitLock.id}
                        </span>
                        <h3 className="text-base sm:text-lg font-bold text-slate-900">
                          Bu Ürün Şu Anda İşleme Kilitlidir
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                          <strong className="text-slate-900">
                            {pendingExitLock.requestedByName} ({pendingExitLock.requestedByCode})
                          </strong>{' '}
                          tarafından bu ürün için{' '}
                          <strong className="text-rose-700 font-mono">
                            {pendingExitLock.amount} Koli
                          </strong>{' '}
                          ürün çıkışı talebi gönderilmiştir. Depo Sorumlusu bu talebi onaylayana veya reddedene kadar başka bir depo çalışanı bu ürün üzerinde giriş, çıkış veya transfer işlemi yapamaz.
                        </p>
                      </div>
                    </div>
                  ) : (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <h3 className="text-base font-bold text-slate-900">
                        {meta.title} {isWorkerApprovalMode ? 'Onay Talebi Formu' : 'Kayıt Formu'}
                      </h3>
                      <span className="text-xs font-mono font-bold text-teal-800 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                        {mode === 'STOK_ÇIKIŞI'
                          ? 'Otomatik FEFO Tahsisi'
                          : `Parti: ${mode === 'STOK_GİRİŞİ' ? entryLotNumber : activeBatch?.lotNumber}`}
                      </span>
                    </div>

                    {/* Own Pending Exit Info */}
                    {isOwnPendingExit && pendingExitLock && (
                      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
                        <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <div>
                          <strong className="block text-amber-900">
                            Onay Bekleyen Çıkış Talebiniz Var ({pendingExitLock.id})
                          </strong>
                          Bu ürün için gönderdiğiniz <strong>{pendingExitLock.amount} Koli</strong> çıkış talebi Depo Sorumlusu onayını bekliyor. Onay alınana kadar diğer depo çalışanları bu ürün üzerinde işlem yapamaz.
                        </div>
                      </div>
                    )}

                    {/* Supervisor Info when product has a pending exit request */}
                    {(currentRole === 'Depo Sorumlusu' || currentRole === 'Admin') && pendingExitLock && (
                      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-start gap-2">
                          <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                          <span>
                            <strong>{pendingExitLock.requestedByName}</strong> bu ürün için{' '}
                            <strong>{pendingExitLock.amount} Koli</strong> çıkış onayı bekliyor ({pendingExitLock.id}). Yetkiniz gereği doğrudan işlem yapabilir veya onay ekranından talebi sonuçlandırabilirsiniz.
                          </span>
                        </div>
                        {onOpenApprovals && (
                          <button
                            type="button"
                            onClick={onOpenApprovals}
                            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                          >
                            Onay Taleplerine Git
                          </button>
                        )}
                      </div>
                    )}

                    {/* Worker Hierarchical Approval Notice */}
                    {isWorkerApprovalMode && (
                      <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900 flex items-start gap-2">
                        <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                        <span>
                          <strong>Hiyerarşik Onay Akışı:</strong> Depo Çalışanı rolünde gönderdiğiniz bu işlem doğrudan stok bakiyesini değiştirmez; <strong>Depo Sorumlusu</strong> onayına iletilir.
                          {mode === 'STOK_ÇIKIŞI' &&
                            ' Çıkış talebi gönderildiğinde onay alınana kadar bu ürün diğer çalışanların işlemlerine kilitlenir.'}
                        </span>
                      </div>
                    )}

                    {/* Natural Operational Validation / Error Banner */}
                    {validationError && (
                      <div className="p-3.5 sm:p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-2.5">
                        <div className="flex items-start gap-2.5">
                          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <h4 className="text-xs sm:text-sm font-bold text-rose-900">
                              {validationError.title}
                            </h4>
                            <p className="text-xs text-rose-800 leading-relaxed">
                              {validationError.message}
                            </p>
                          </div>
                        </div>

                        {validationError.canRedirectQuarantine && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setValidationError(null);
                                setTargetShelf('KARANTINA-01');
                                setNote('SKT süresi yaklaştığı için Karantina alanına alındı.');
                                onSwitchMode('TRANSFER');
                              }}
                              className="w-full sm:w-auto px-3.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer text-center"
                            >
                              Karantina Transfer Ekranına Geç
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Success Banner */}
                    {successBanner && (
                      <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-medium text-emerald-800 flex items-center gap-2.5">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                        <span>{successBanner}</span>
                      </div>
                    )}

                    {/* Automatic FEFO Multi-Batch Allocation Summary */}
                    {mode === 'STOK_ÇIKIŞI' && fefoAllocations.length > 0 && (
                      <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                        <div className="font-bold text-emerald-800">
                          Otomatik FEFO Düşüm Planı:
                        </div>
                        <div className="font-mono text-[11px] sm:text-xs flex flex-wrap items-center gap-1.5">
                          {fefoAllocations.map((alloc, idx) => (
                            <React.Fragment key={alloc.lotNumber}>
                              {idx > 0 && <span className="text-emerald-500">→</span>}
                              <span className="bg-white border border-emerald-200 px-2 py-0.5 rounded font-semibold">
                                {alloc.lotNumber}: -{alloc.amount} {selectedProduct.unit}
                              </span>
                            </React.Fragment>
                          ))}
                        </div>
                      </div>
                    )}

                    {mode === 'STOK_GİRİŞİ' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Gelen Parti (Lot) Numarası *
                          </label>
                          <input
                            type="text"
                            required
                            value={entryLotNumber}
                            onChange={(e) => setEntryLotNumber(e.target.value)}
                            placeholder="Örn: LOT-26-001"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 font-mono focus:outline-none focus:border-teal-600 focus:bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Son Kullanma Tarihi (SKT) *
                          </label>
                          <input
                            type="date"
                            required
                            value={entryExpiryDate}
                            onChange={(e) => setEntryExpiryDate(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 font-mono focus:outline-none focus:border-teal-600 focus:bg-white"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          {mode === 'SAYIM_DÜZELTME'
                            ? 'Fiziksel Sayılan Net Miktar (Koli) *'
                            : 'İşlem Miktarı (Koli) *'}
                        </label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setAmount(Math.max(mode === 'SAYIM_DÜZELTME' ? 0 : 1, amount - 1))}
                            className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-bold flex items-center justify-center shrink-0 active:scale-95"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={mode === 'SAYIM_DÜZELTME' ? '0' : '1'}
                            required
                            value={amount}
                            onChange={(e) => {
                              setAmount(Number(e.target.value));
                              setValidationError(null);
                            }}
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 font-mono font-bold text-center focus:outline-none focus:border-teal-600 focus:bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => setAmount(amount + 1)}
                            className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-bold flex items-center justify-center shrink-0 active:scale-95"
                          >
                            +
                          </button>
                        </div>

                        {/* Quick Presets */}
                        <div className="flex gap-1.5 mt-2">
                          {[5, 10, 25, 50].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setAmount(preset)}
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-mono font-semibold"
                            >
                              +{preset}
                            </button>
                          ))}
                          {mode === 'STOK_ÇIKIŞI' ? (
                            totalEligibleFefoStock > 0 && (
                              <button
                                type="button"
                                onClick={() => setAmount(totalEligibleFefoStock)}
                                className="px-2 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 text-[11px] font-semibold border border-teal-200"
                              >
                                Tümü ({totalEligibleFefoStock})
                              </button>
                            )
                          ) : (
                            activeBatch &&
                            mode !== 'STOK_GİRİŞİ' && (
                              <button
                                type="button"
                                onClick={() => setAmount(activeBatch.quantity)}
                                className="px-2 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 text-[11px] font-semibold border border-teal-200"
                              >
                                Tümü ({activeBatch.quantity})
                              </button>
                            )
                          )}
                        </div>

                        {mode === 'STOK_ÇIKIŞI' ? (
                          <span className="text-[11px] sm:text-xs text-slate-500 mt-1.5 block">
                            Sevkiyata uygun toplam FEFO stok:{' '}
                            <strong className="text-slate-800 font-mono">
                              {totalEligibleFefoStock} {selectedProduct.unit}
                            </strong>{' '}
                            ({eligibleFefoBatches.length} uygun parti)
                          </span>
                        ) : (
                          activeBatch &&
                          mode !== 'STOK_GİRİŞİ' && (
                            <span className="text-[11px] sm:text-xs text-slate-500 mt-1.5 block">
                              Seçili partide mevcut:{' '}
                              <strong className="text-slate-800 font-mono">
                                {activeBatch.quantity} {selectedProduct.unit}
                              </strong>{' '}
                              (Kalan SKT: {diffDays} gün)
                            </span>
                          )
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          {mode === 'STOK_GİRİŞİ' || mode === 'TRANSFER'
                            ? 'Hedef Raf Konumu *'
                            : 'İşlem Noktası'}
                        </label>
                        {mode === 'STOK_GİRİŞİ' || mode === 'TRANSFER' ? (
                          <>
                            <select
                              value={targetShelf}
                              onChange={(e) => setTargetShelf(e.target.value)}
                              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 font-mono focus:outline-none focus:border-teal-600 focus:bg-white"
                            >
                              {availableShelves.length === 0 ? (
                                <option value="">
                                  {mode === 'TRANSFER' && isActiveBatchQuarantined
                                    ? 'Tanımlı başka karantina rafı yok'
                                    : selectedProduct
                                    ? `${selectedProduct.zone} bölgesinde tanımlı raf yok`
                                    : 'Önce Admin Panelinden Raf Ekleyin'}
                                </option>
                              ) : (
                                availableShelves.map((s) => (
                                  <option key={s.id} value={s.code}>
                                    {s.code} ({s.label})
                                  </option>
                                ))
                              )}
                            </select>
                            {mode === 'TRANSFER' && isActiveBatchQuarantined && (
                              <span className="text-[11px] text-rose-700 font-medium mt-1.5 block">
                                Karantinadaki ürünler yalnızca Karantina rafları arasında taşınabilir; diğer depo ve raflara aktarım kapalıdır.
                              </span>
                            )}
                          </>
                        ) : (
                          <input
                            type="text"
                            disabled
                            value={
                              mode === 'STOK_ÇIKIŞI'
                                ? 'SEVKİYAT ÇIKIŞ RAMPASI'
                                : activeBatch?.shelfLocation || ''
                            }
                            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-base sm:text-sm text-slate-600 font-mono"
                          />
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {mode === 'SAYIM_DÜZELTME'
                          ? 'Sayım Farkı Gerekçesi (Zorunlu) *'
                          : 'İrsaliye / İşlem Açıklaması'}
                      </label>
                      <input
                        type="text"
                        required={mode === 'SAYIM_DÜZELTME' && systemRules.requireCountNote}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder={
                          mode === 'SAYIM_DÜZELTME'
                            ? 'Örn: Raf sayımında 2 kutu hasarlı ambalaj tespit edildi.'
                            : 'İsteğe bağlı sipariş veya sevkiyat notu...'
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 focus:bg-white"
                      />
                    </div>

                    <div className="pt-2">
                      <button
                        type="submit"
                        disabled={isSubmitting || (isOwnPendingExit && mode === 'STOK_ÇIKIŞI')}
                        className={`w-full py-3.5 rounded-xl text-sm sm:text-base font-bold ${meta.btnClass} transition-all shadow-md cursor-pointer disabled:opacity-50 active:scale-[0.99] flex items-center justify-center gap-2`}
                      >
                        {isWorkerApprovalMode ? (
                          <>
                            <Send className="w-4 h-4" />
                            <span>
                              {isSubmitting
                                ? 'Onay İsteği Gönderiliyor...'
                                : 'Depo Sorumlusuna Onay İsteği Gönder'}
                            </span>
                          </>
                        ) : isSubmitting ? (
                          'İşlem Kaydediliyor...'
                        ) : (
                          `${meta.title} Kaydını Tamamla`
                        )}
                      </button>
                    </div>
                  </form>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Fotoğraf Büyütme (Lightbox) Modalı */}
      {isImageModalOpen && selectedProduct?.imageUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsImageModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200 p-4 sm:p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="min-w-0 pr-2">
                <h3 className="font-bold text-slate-900 text-sm sm:text-base truncate">
                  {selectedProduct.name}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {selectedProduct.sku} • EAN: {selectedProduct.barcode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsImageModalOpen(false)}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 rounded-xl p-2 border border-slate-100 flex items-center justify-center max-h-[70vh] overflow-hidden">
              <img
                src={selectedProduct.imageUrl}
                alt={selectedProduct.name}
                className="max-h-[60vh] max-w-full object-contain rounded-lg"
              />
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <span>{selectedProduct.category} • {selectedProduct.form}</span>
              <button
                type="button"
                onClick={() => setIsImageModalOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-medium hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Kapat
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
