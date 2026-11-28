'use client';

import React, { useMemo, useState } from 'react';
import {
  ShieldAlert,
  Lock,
  ArrowLeft,
  AlertOctagon,
  Clock,
  Sliders,
  Search,
  CheckCircle2,
  ArrowLeftRight,
  ClipboardCheck,
  MapPin,
  Layers,
  Info,
  Package,
  Settings,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  Product,
  ShelfLocation,
  SystemRules,
  Transaction,
  UserRole,
  QuarantineBatchItem,
  QuarantineCategory,
  buildQuarantineList,
  getServingLabel,
  cartonsToUnits,
  WAREHOUSE_REFERENCE_DATE,
} from '../data/mockData';

interface QuarantineListPanelProps {
  currentRole: UserRole;
  products: Product[];
  shelves: ShelfLocation[];
  transactions: Transaction[];
  systemRules: SystemRules;
  onQuickMoveToQuarantine: (
    item: QuarantineBatchItem,
    targetQuarantineShelf: string
  ) => { success: boolean; error?: string };
  onReleaseFromQuarantine: (
    item: QuarantineBatchItem,
    targetReturnShelf: string
  ) => { success: boolean; error?: string };
  onOpenTransferForProduct: (product: Product) => void;
  onOpenCountAdjustForProduct: (product: Product) => void;
  onOpenAdminRules: () => void;
  onBackHome: () => void;
}

type QuarantineViewTab = 'ALL_SEPARATED' | QuarantineCategory;
type ShelfStatusFilter = 'ALL' | 'IN_QUARANTINE' | 'NEEDS_TRANSFER';

export const QuarantineListPanel: React.FC<QuarantineListPanelProps> = ({
  currentRole,
  products,
  shelves,
  transactions,
  systemRules,
  onQuickMoveToQuarantine,
  onReleaseFromQuarantine,
  onOpenTransferForProduct,
  onOpenCountAdjustForProduct,
  onOpenAdminRules,
  onBackHome,
}) => {
  const [activeTab, setActiveTab] = useState<QuarantineViewTab>('ALL_SEPARATED');
  const [searchQuery, setSearchQuery] = useState('');
  const [shelfStatusFilter, setShelfStatusFilter] = useState<ShelfStatusFilter>('ALL');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [releaseModalItem, setReleaseModalItem] = useState<QuarantineBatchItem | null>(null);
  const [releaseTargetShelf, setReleaseTargetShelf] = useState<string>('');

  const minBuffer = Math.max(1, systemRules.minExpiryDaysForExit || 30);
  const ruleUpperBound = Math.max(60, minBuffer + 30);

  const defaultQuarantineShelf = useMemo(() => {
    const activeKarantina = shelves.find(
      (s) => s.isActive && (s.zone === 'KARANTINA' || s.code.toUpperCase().includes('KARANTINA'))
    );
    return activeKarantina?.code || 'KARANTINA-01';
  }, [shelves]);

  const nonQuarantineShelves = useMemo(
    () =>
      shelves.filter(
        (s) => s.isActive && s.zone !== 'KARANTINA' && !s.code.toUpperCase().includes('KARANTINA')
      ),
    [shelves]
  );

  const findPreviousNonQuarantineShelf = (item: QuarantineBatchItem): string => {
    // Son transfer kayıtlarından karantinaya alınmadan önceki rafı bul
    const prevTransfer = transactions.find(
      (t) =>
        t.type === 'TRANSFER' &&
        t.productSku === item.product.sku &&
        t.lotNumber === item.batch.lotNumber &&
        t.targetShelf.toUpperCase().includes('KARANTINA') &&
        t.sourceShelf &&
        !t.sourceShelf.toUpperCase().includes('KARANTINA')
    );
    if (prevTransfer && nonQuarantineShelves.some((s) => s.code === prevTransfer.sourceShelf)) {
      return prevTransfer.sourceShelf;
    }
    const zoneMatch = nonQuarantineShelves.find((s) => s.zone === item.product.zone);
    return zoneMatch?.code || nonQuarantineShelves[0]?.code || 'RAF-A1-01-01';
  };

  const openReleaseModal = (item: QuarantineBatchItem) => {
    const suggestedShelf = findPreviousNonQuarantineShelf(item);
    setReleaseTargetShelf(suggestedShelf);
    setReleaseModalItem(item);
  };

  const handleConfirmRelease = () => {
    if (!releaseModalItem || !releaseTargetShelf) return;
    const res = onReleaseFromQuarantine(releaseModalItem, releaseTargetShelf);
    if (res.success) {
      setFeedback({
        type: 'success',
        message: `${releaseModalItem.product.name} (${releaseModalItem.batch.lotNumber}) karantinadan çıkarılarak ${releaseTargetShelf} rafına geri alındı.`,
      });
    } else {
      setFeedback({
        type: 'error',
        message: res.error || 'Karantinadan çıkarma işlemi sırasında bir hata oluştu.',
      });
    }
    setReleaseModalItem(null);
    setTimeout(() => setFeedback(null), 5000);
  };

  const allItems = useMemo(
    () => buildQuarantineList(products, minBuffer),
    [products, minBuffer]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allItems.filter((item) => {
      if (shelfStatusFilter === 'IN_QUARANTINE' && !item.isPhysicallyQuarantined) {
        return false;
      }
      if (shelfStatusFilter === 'NEEDS_TRANSFER' && item.isPhysicallyQuarantined) {
        return false;
      }
      if (!q) return true;
      return (
        item.product.name.toLowerCase().includes(q) ||
        item.product.sku.toLowerCase().includes(q) ||
        item.product.barcode.toLowerCase().includes(q) ||
        item.batch.lotNumber.toLowerCase().includes(q) ||
        item.batch.shelfLocation.toLowerCase().includes(q)
      );
    });
  }, [allItems, searchQuery, shelfStatusFilter]);

  const expiredItems = useMemo(
    () => filteredItems.filter((i) => i.category === 'EXPIRED'),
    [filteredItems]
  );
  const sktPlus30Items = useMemo(
    () => filteredItems.filter((i) => i.category === 'SKT_PLUS_30'),
    [filteredItems]
  );
  const rule30To60Items = useMemo(
    () => filteredItems.filter((i) => i.category === 'RULE_30_60'),
    [filteredItems]
  );
  const physicalOver60Items = useMemo(
    () => filteredItems.filter((i) => i.category === 'PHYSICAL_OVER_60'),
    [filteredItems]
  );

  // Unfiltered counts for top KPI cards
  const rawCounts = useMemo(() => {
    const countAndCartons = (cat: QuarantineCategory) => {
      const list = allItems.filter((i) => i.category === cat);
      return {
        batches: list.length,
        cartons: list.reduce((sum, i) => sum + i.batch.quantity, 0),
        triggered: list.filter((i) => i.isRuleTriggered).length,
      };
    };
    return {
      expired: countAndCartons('EXPIRED'),
      plus30: countAndCartons('SKT_PLUS_30'),
      rule3060: countAndCartons('RULE_30_60'),
      over60: countAndCartons('PHYSICAL_OVER_60'),
    };
  }, [allItems]);

  // Strict RBAC Protection: Admin only
  if (currentRole !== 'Admin') {
    return (
      <div className="max-w-2xl mx-auto my-8 p-8 bg-white border-2 border-rose-200 rounded-2xl shadow-sm text-center space-y-6">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200 font-mono">
            <Lock className="w-3.5 h-3.5" />
            Yetkisiz Erişim • Yalnızca Admin
          </span>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
            Karantinaya Alınanlar Listesine Erişim Yetkiniz Yok
          </h2>
          <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
            SKT&apos;si geçmiş ürünler, SKT +{minBuffer} günlük veriler ve +{minBuffer} ile +
            {ruleUpperBound} gün arası kural mekanizması inceleme ekranı yalnızca{' '}
            <strong className="text-slate-900">Admin (Sistem Yöneticisi)</strong> rolüne
            tanımlanmıştır. Aktif rolünüz:{' '}
            <strong className="text-rose-700">{currentRole}</strong>.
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

  const handleQuickQuarantine = (item: QuarantineBatchItem) => {
    const res = onQuickMoveToQuarantine(item, defaultQuarantineShelf);
    if (res.success) {
      setFeedback({
        type: 'success',
        message: `${item.product.name} (${item.batch.lotNumber}) partisi ${defaultQuarantineShelf} karantina rafına aktarıldı ve denetim kaydına işlendi.`,
      });
    } else {
      setFeedback({
        type: 'error',
        message: res.error || 'Karantinaya aktarım sırasında bir hata oluştu.',
      });
    }
    setTimeout(() => setFeedback(null), 5000);
  };

  const renderBatchRow = (item: QuarantineBatchItem) => {
    const totalUnits = cartonsToUnits(item.batch.quantity, item.product.unitsPerCarton);
    const servingLabel = getServingLabel(item.product.form);
    const daysUntilRule = item.daysRemaining - item.disposalThresholdDays;

    return (
      <div
        key={`${item.product.id}-${item.batch.lotNumber}`}
        className="p-3.5 sm:p-4 rounded-xl bg-white border border-slate-200 hover:border-slate-300 transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-3.5"
      >
        <div className="space-y-2 min-w-0 flex-1">
          {/* Top line: Lot + Product Name + SKU */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200">
              {item.batch.lotNumber}
            </span>
            <span className="font-mono text-[11px] font-semibold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">
              {item.product.sku}
            </span>
            <h4 className="text-sm font-bold text-slate-900 truncate">{item.product.name}</h4>
          </div>

          {/* Middle line: SKT, Remaining Days, Quantity, Shelf */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-800">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              SKT: {item.batch.expiryDate}
            </span>

            {item.daysRemaining <= 0 ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                {item.daysRemaining === 0
                  ? 'Bugün SKT Doluyor'
                  : `${Math.abs(item.daysRemaining)} gün geçti`}
              </span>
            ) : item.daysRemaining <= minBuffer ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-100 text-orange-800 border border-orange-200">
                {item.daysRemaining} gün kaldı (≤ +{minBuffer} gün)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                {item.daysRemaining} gün kaldı
              </span>
            )}

            <span className="inline-flex items-center gap-1 font-medium text-slate-700">
              <Package className="w-3.5 h-3.5 text-slate-400" />
              <strong>{item.batch.quantity} Koli</strong> ({totalUnits} {item.product.unit})
            </span>

            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold border ${
                item.isPhysicallyQuarantined
                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              <MapPin className="w-3 h-3" />
              {item.batch.shelfLocation}
              {item.isPhysicallyQuarantined ? ' • Karantina Rafında' : ' • Aktif Rafta'}
            </span>
          </div>

          {/* Rule Mechanism Breakdown (especially informative for +30..+60 and >60) */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 px-2.5 py-0.5 rounded-lg font-mono">
              Kural: {item.product.servingsPerUnit} {servingLabel} + {item.minBufferDays} gün ={' '}
              <strong className="text-slate-900">{item.disposalThresholdDays} gün eşiği</strong>
            </span>

            {item.category === 'RULE_30_60' &&
              (item.isRuleTriggered ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-800 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-lg">
                  <ShieldAlert className="w-3 h-3" />
                  Kural Tetiklendi ({item.daysRemaining} ≤ {item.disposalThresholdDays} gün) •
                  Sevkiyat Engelli
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-lg">
                  <Info className="w-3 h-3" />
                  Kural İzlemede • {daysUntilRule} gün sonra karantina kuralı devreye girer
                </span>
              ))}

            {item.category === 'PHYSICAL_OVER_60' && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-lg">
                {item.isPhysicallyQuarantined
                  ? 'Fiziksel Karantina Rafında İzole'
                  : `Yüksek Servis Eşiği (${item.disposalThresholdDays} gün) Nedeniyle Engelli`}
              </span>
            )}
          </div>
        </div>

        {/* Right: Quick Admin Actions */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
          {!item.isPhysicallyQuarantined ? (
            <button
              type="button"
              onClick={() => handleQuickQuarantine(item)}
              className="flex-1 sm:flex-none px-3 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Karantinaya Al ({defaultQuarantineShelf})</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openReleaseModal(item)}
              title="Yanlışlıkla karantinaya alındıysa geri almak için tıklayın"
              className="group flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-emerald-50 border border-rose-200 hover:border-emerald-300 text-rose-800 hover:text-emerald-800 text-xs font-semibold transition-all cursor-pointer active:scale-95"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-rose-600 group-hover:hidden" />
              <RotateCcw className="w-3.5 h-3.5 text-emerald-600 hidden group-hover:inline" />
              <span className="group-hover:hidden">Karantinada</span>
              <span className="hidden group-hover:inline">Karantinadan Çıkar</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenTransferForProduct(item.product)}
            title="Transfer ekranında aç"
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-indigo-700" />
            <span>Transfer</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenCountAdjustForProduct(item.product)}
            title="Sayım / İmha düzeltmesi yap"
            className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5"
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-amber-700" />
            <span>Sayım / İmha</span>
          </button>
        </div>
      </div>
    );
  };

  const showExpired = activeTab === 'ALL_SEPARATED' || activeTab === 'EXPIRED';
  const showPlus30 = activeTab === 'ALL_SEPARATED' || activeTab === 'SKT_PLUS_30';
  const showRule3060 = activeTab === 'ALL_SEPARATED' || activeTab === 'RULE_30_60';
  const showOver60 =
    (activeTab === 'ALL_SEPARATED' && physicalOver60Items.length > 0) ||
    activeTab === 'PHYSICAL_OVER_60';

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Top Header Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="flex items-center gap-1.5 px-3 py-2 sm:px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs sm:text-sm font-semibold transition-all cursor-pointer shrink-0 active:scale-95"
          >
            <ArrowLeft className="w-4 h-4 text-teal-700" />
            <span>Ana Ekran</span>
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Karantinaya Alınanlar Listesi
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-900 text-white">
                <Lock className="w-3 h-3 text-rose-400" />
                Sadece Admin
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              SKT&apos;si geçmiş ürünler, SKT +{minBuffer} günlük veriler ve +{minBuffer} ile +
              {ruleUpperBound} gün arası kural mekanizması ayrı ayrı izlenir. (Referans:{' '}
              <span className="font-mono">{WAREHOUSE_REFERENCE_DATE}</span>)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenAdminRules}
          className="w-full lg:w-auto flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-all cursor-pointer shrink-0"
        >
          <Settings className="w-3.5 h-3.5 text-teal-400" />
          <span>Kural Parametrelerini Düzenle</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-2.5 shadow-2xs ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* 3 Primary Category Summary Cards (+ optional 4th if >60 physical quarantine exists) */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          rawCounts.over60.batches > 0 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
        } gap-3.5`}
      >
        {/* Card 1: SKT'si Geçmiş */}
        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'EXPIRED' ? 'ALL_SEPARATED' : 'EXPIRED')}
          className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer shadow-2xs ${
            activeTab === 'EXPIRED'
              ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-200'
              : 'bg-white border-rose-200 hover:border-rose-400'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="p-2 rounded-xl bg-rose-100 text-rose-700 border border-rose-200">
              <AlertOctagon className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 font-mono">
              SKT ≤ 0 Gün
            </span>
          </div>
          <h3 className="text-sm font-bold text-slate-900">SKT&apos;si Geçmiş Ürünler</h3>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-bold font-mono text-rose-700">
              {rawCounts.expired.batches} Parti
            </span>
            <span className="text-xs text-slate-500 font-mono">
              ({rawCounts.expired.cartons} Koli)
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Miadı dolmuş, kesin sevkiyat yasaklı ve imha/karantina zorunlu partiler.
          </p>
        </button>

        {/* Card 2: SKT +30 Günlük Veriler */}
        <button
          type="button"
          onClick={() =>
            setActiveTab(activeTab === 'SKT_PLUS_30' ? 'ALL_SEPARATED' : 'SKT_PLUS_30')
          }
          className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer shadow-2xs ${
            activeTab === 'SKT_PLUS_30'
              ? 'bg-orange-50 border-orange-500 ring-2 ring-orange-200'
              : 'bg-white border-orange-200 hover:border-orange-400'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="p-2 rounded-xl bg-orange-100 text-orange-700 border border-orange-200">
              <Clock className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200 font-mono">
              1 – +{minBuffer} Gün
            </span>
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            SKT +{minBuffer} Günlük Veriler
          </h3>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-bold font-mono text-orange-700">
              {rawCounts.plus30.batches} Parti
            </span>
            <span className="text-xs text-slate-500 font-mono">
              ({rawCounts.plus30.cartons} Koli)
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Zorunlu {minBuffer} günlük güvenlik marjı içindeki tüm ürünler (otomatik karantina).
          </p>
        </button>

        {/* Card 3: SKT +30 ile +60 Arası Kural Mekanizması */}
        <button
          type="button"
          onClick={() =>
            setActiveTab(activeTab === 'RULE_30_60' ? 'ALL_SEPARATED' : 'RULE_30_60')
          }
          className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer shadow-2xs ${
            activeTab === 'RULE_30_60'
              ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-200'
              : 'bg-white border-amber-200 hover:border-amber-400'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="p-2 rounded-xl bg-amber-100 text-amber-800 border border-amber-200">
              <Sliders className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 font-mono">
              +{minBuffer} – +{ruleUpperBound} Gün
            </span>
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            SKT +{minBuffer} / +{ruleUpperBound} Kural Mekanizması
          </h3>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl font-bold font-mono text-amber-800">
              {rawCounts.rule3060.batches} Parti
            </span>
            <span className="text-xs text-slate-500 font-mono">
              ({rawCounts.rule3060.triggered} kural engelli)
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Servis sayısı + {minBuffer} gün formülüyle dinamik karantina/izleme değerlendirmesi.
          </p>
        </button>

        {/* Optional Card 4: Fiziksel Karantina (>60 Gün) */}
        {rawCounts.over60.batches > 0 && (
          <button
            type="button"
            onClick={() =>
              setActiveTab(
                activeTab === 'PHYSICAL_OVER_60' ? 'ALL_SEPARATED' : 'PHYSICAL_OVER_60'
              )
            }
            className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer shadow-2xs ${
              activeTab === 'PHYSICAL_OVER_60'
                ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-200'
                : 'bg-white border-indigo-200 hover:border-indigo-400'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="p-2 rounded-xl bg-indigo-100 text-indigo-700 border border-indigo-200">
                <Layers className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200 font-mono">
                &gt; +{ruleUpperBound} Gün
              </span>
            </div>
            <h3 className="text-sm font-bold text-slate-900">Diğer Karantina Kayıtları</h3>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-xl font-bold font-mono text-indigo-700">
                {rawCounts.over60.batches} Parti
              </span>
              <span className="text-xs text-slate-500 font-mono">
                ({rawCounts.over60.cartons} Koli)
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Karantina rafında izole veya 60+ servis eşiğine takılan partiler.
            </p>
          </button>
        )}
      </div>

      {/* Filter & View Switcher Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Tabs */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 lg:pb-0 no-scrollbar bg-slate-100 p-1 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('ALL_SEPARATED')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer shrink-0 ${
              activeTab === 'ALL_SEPARATED'
                ? 'bg-white text-teal-800 shadow-xs border border-slate-200/80'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tümü (Ayrı Bölümler)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('EXPIRED')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer shrink-0 ${
              activeTab === 'EXPIRED'
                ? 'bg-white text-rose-700 shadow-xs border border-rose-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            SKT&apos;si Geçmiş ({expiredItems.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('SKT_PLUS_30')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer shrink-0 ${
              activeTab === 'SKT_PLUS_30'
                ? 'bg-white text-orange-700 shadow-xs border border-orange-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            SKT +{minBuffer} Gün ({sktPlus30Items.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('RULE_30_60')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer shrink-0 ${
              activeTab === 'RULE_30_60'
                ? 'bg-white text-amber-800 shadow-xs border border-amber-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            +{minBuffer} / +{ruleUpperBound} Kuralı ({rule30To60Items.length})
          </button>
          {rawCounts.over60.batches > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('PHYSICAL_OVER_60')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer shrink-0 ${
                activeTab === 'PHYSICAL_OVER_60'
                  ? 'bg-white text-indigo-700 shadow-xs border border-indigo-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Diğer ({physicalOver60Items.length})
            </button>
          )}
        </div>

        {/* Search & Shelf Filter */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1 sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="SKU, ürün adı, lot veya raf ara..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-teal-600"
            />
          </div>

          <select
            value={shelfStatusFilter}
            onChange={(e) => setShelfStatusFilter(e.target.value as ShelfStatusFilter)}
            className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-700 focus:outline-none focus:border-teal-600"
          >
            <option value="ALL">Tüm Raflar</option>
            <option value="IN_QUARANTINE">Fiziksel Karantina Rafındakiler</option>
            <option value="NEEDS_TRANSFER">Karantinaya Aktarılması Gerekenler</option>
          </select>
        </div>
      </div>

      {/* SECTION 1: SKT'Sİ GEÇMİŞ ÜRÜNLER */}
      {showExpired && (
        <section className="bg-white border-2 border-rose-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="px-4 sm:px-5 py-3.5 bg-rose-50/80 border-b border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
                <AlertOctagon className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  1. SKT&apos;si Geçmiş Ürünler
                </h3>
                <p className="text-[11px] sm:text-xs text-rose-800">
                  Son kullanma tarihi dolmuş partiler (SKT ≤ {WAREHOUSE_REFERENCE_DATE}). Kesinlikle
                  sevkiyata çıkamaz, karantina ve imha sürecine alınmalıdır.
                </p>
              </div>
            </div>
            <span className="self-start sm:self-center px-3 py-1 rounded-full text-xs font-bold font-mono bg-rose-700 text-white shrink-0">
              {expiredItems.length} Parti
            </span>
          </div>

          <div className="p-3.5 sm:p-4 bg-rose-50/20 space-y-2.5">
            {expiredItems.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>SKT&apos;si geçmiş ürün partisi bulunmuyor.</span>
              </div>
            ) : (
              expiredItems.map(renderBatchRow)
            )}
          </div>
        </section>
      )}

      {/* SECTION 2: SKT +30 GÜNLÜK VERİLER */}
      {showPlus30 && (
        <section className="bg-white border-2 border-orange-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="px-4 sm:px-5 py-3.5 bg-orange-50/80 border-b border-orange-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-orange-100 text-orange-700 border border-orange-200 shrink-0">
                <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  2. SKT +{minBuffer} Günlük Veriler (1 – {minBuffer} Gün Kalan)
                </h3>
                <p className="text-[11px] sm:text-xs text-orange-900">
                  Minimum SKT sevkiyat engeli ({minBuffer} gün) içinde kalan tüm partiler. Ürün
                  servis sayısından bağımsız olarak sevkiyata kapalıdır.
                </p>
              </div>
            </div>
            <span className="self-start sm:self-center px-3 py-1 rounded-full text-xs font-bold font-mono bg-orange-600 text-white shrink-0">
              {sktPlus30Items.length} Parti
            </span>
          </div>

          <div className="p-3.5 sm:p-4 bg-orange-50/20 space-y-2.5">
            {sktPlus30Items.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>SKT +{minBuffer} günlük aralıkta parti bulunmuyor.</span>
              </div>
            ) : (
              sktPlus30Items.map(renderBatchRow)
            )}
          </div>
        </section>
      )}

      {/* SECTION 3: SKT +30 İLE +60 ARASI KURAL MEKANİZMASI */}
      {showRule3060 && (
        <section className="bg-white border-2 border-amber-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="px-4 sm:px-5 py-3.5 bg-amber-50/80 border-b border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                <Sliders className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  3. SKT +{minBuffer} ile +{ruleUpperBound} Gün Arası Kural Mekanizması
                </h3>
                <p className="text-[11px] sm:text-xs text-amber-900">
                  Bu aralıktaki ürünler sabit gün sınırına göre değil,{' '}
                  <strong>Kutu İçi Servis Sayısı + {minBuffer} Gün</strong> kural motoruna göre
                  karantina veya FEFO izleme kararı alır.
                </p>
              </div>
            </div>
            <span className="self-start sm:self-center px-3 py-1 rounded-full text-xs font-bold font-mono bg-amber-700 text-white shrink-0">
              {rule30To60Items.length} Parti
            </span>
          </div>

          {/* Transparent Rule Mechanism Explanation Box */}
          <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-amber-200/70">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                <span className="block text-[11px] font-bold text-slate-800 uppercase tracking-wide">
                  Kural Formülü
                </span>
                <p className="text-slate-600 mt-0.5 font-mono text-[11px]">
                  Eşik = Servis/Tablet + {minBuffer} gün
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200">
                <span className="block text-[11px] font-bold text-rose-800 uppercase tracking-wide">
                  Kural Tetiklendi (Karantina)
                </span>
                <p className="text-rose-900/80 mt-0.5 text-[11px]">
                  Kalan gün ≤ Eşik ise (örn: 30 tablet → 60 gün) sevkiyat otomatik engellenir.
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200">
                <span className="block text-[11px] font-bold text-amber-900 uppercase tracking-wide">
                  Kural İzlemede (Yaklaşan)
                </span>
                <p className="text-amber-900/80 mt-0.5 text-[11px]">
                  Kalan gün &gt; Eşik ise (örn: 20 pastil → 50 gün, kalan 55 gün) FEFO izlemede
                  tutulur.
                </p>
              </div>
            </div>
          </div>

          <div className="p-3.5 sm:p-4 bg-amber-50/15 space-y-2.5">
            {rule30To60Items.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>
                  SKT +{minBuffer} ile +{ruleUpperBound} gün aralığında kural mekanizmasına giren
                  parti bulunmuyor.
                </span>
              </div>
            ) : (
              rule30To60Items.map(renderBatchRow)
            )}
          </div>
        </section>
      )}

      {/* OPTIONAL SECTION 4: FİZİKSEL KARANTİNA (>60 GÜN) */}
      {showOver60 && (
        <section className="bg-white border-2 border-indigo-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="px-4 sm:px-5 py-3.5 bg-indigo-50/80 border-b border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-indigo-100 text-indigo-700 border border-indigo-200 shrink-0">
                <Layers className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  Diğer Karantina Kayıtları (&gt; +{ruleUpperBound} Gün)
                </h3>
                <p className="text-[11px] sm:text-xs text-indigo-900">
                  Hasar/iade nedeniyle fiziksel karantina rafına ayrılan veya 60+ servis eşiği
                  nedeniyle sevkiyat engeline takılan partiler.
                </p>
              </div>
            </div>
            <span className="self-start sm:self-center px-3 py-1 rounded-full text-xs font-bold font-mono bg-indigo-700 text-white shrink-0">
              {physicalOver60Items.length} Parti
            </span>
          </div>

          <div className="p-3.5 sm:p-4 bg-indigo-50/15 space-y-2.5">
            {physicalOver60Items.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Bu kategoride kayıt bulunmuyor.</span>
              </div>
            ) : (
              physicalOver60Items.map(renderBatchRow)
            )}
          </div>
        </section>
      )}

      {/* Release From Quarantine Confirmation Modal */}
      {releaseModalItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Karantinadan Çıkar (Geri Al)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Yanlışlıkla karantinaya alınan partiyi aktif rafa döndürün
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReleaseModalItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Ürün:</span>
                <strong className="text-slate-900 text-right">{releaseModalItem.product.name}</strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Parti (Lot):</span>
                <span className="font-mono font-bold text-slate-800">
                  {releaseModalItem.batch.lotNumber}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Mevcut Karantina Rafı:</span>
                <span className="font-mono font-semibold text-rose-700">
                  {releaseModalItem.batch.shelfLocation}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Miktar:</span>
                <span className="font-mono font-semibold text-slate-800">
                  {releaseModalItem.batch.quantity} Koli
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Geri Alınacak Hedef Depo Rafı *
              </label>
              <select
                value={releaseTargetShelf}
                onChange={(e) => setReleaseTargetShelf(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-xs font-mono text-slate-900 focus:outline-none focus:border-teal-600 focus:bg-white"
              >
                {nonQuarantineShelves
                  .filter((s) => s.zone === releaseModalItem.product.zone)
                  .concat(
                    nonQuarantineShelves.filter((s) => s.zone !== releaseModalItem.product.zone)
                  )
                  .map((s) => (
                    <option key={s.id} value={s.code}>
                      {s.code} ({s.label})
                    </option>
                  ))}
              </select>
              <p className="text-[11px] text-slate-500 mt-1">
                Varsayılan olarak partinin karantinaya alınmadan önceki rafı seçilmiştir.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setReleaseModalItem(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={handleConfirmRelease}
                disabled={!releaseTargetShelf}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Karantinadan Çıkar</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
