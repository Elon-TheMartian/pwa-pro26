import { useState, useRef, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, seedInitialData, SUPPLIER_POLICIES } from './db';
import { compressImageToBase64, scanInvoiceImage } from './billScanner';
import {
    ShieldCheck,
    Search,
    AlertTriangle,
    Clock,
    CheckCircle2,
    Plus,
    Snowflake,
    Share2,
    Calendar,
    Package,
    X,
    Sparkles,
    Camera,
    Loader2,
    Layers,
    Sun,
    Moon,
} from 'lucide-react';
import LicenseLockModal from './components/LicenseLockModal';
import { initOrGetTrialState } from './utils/license';
function getDaysUntilExpiry(expiryDate) {
    if (!expiryDate || expiryDate === 'PENDING') return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const exp = new Date(expiryDate);
    const diffTime = exp - today;
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

function normalizeMedName(name = '') {
    return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeBatchNo(batch = '') {
    return batch.trim().toUpperCase();
}

export default function App() {
    const [theme, setTheme] = useState(() => {
        try {
            const savedTheme = localStorage.getItem('pharmascan_theme');
            return savedTheme === 'dark' || savedTheme === 'light' ? savedTheme : 'light';
        } catch {
            return 'light';
        }
    }); // 'light' | 'dark'
    const [isThemeSwitching, setIsThemeSwitching] = useState(false);

    const toggleTheme = () => {
        setIsThemeSwitching(true);

        setTheme((current) => (current === 'light' ? 'dark' : 'light'));

        window.setTimeout(() => {
            setIsThemeSwitching(false);
        }, 80);
    };
    const [activeTab, setActiveTab] = useState(() => {
        try {
            const savedTab = localStorage.getItem('pharmascan_active_tab');
            return savedTab === 'alerts' || savedTab === 'search' || savedTab === 'pending'
                ? savedTab
                : 'alerts';
        } catch {
            return 'alerts';
        }
    }); // 'alerts' | 'search' | 'pending'
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedSupplier, setSelectedSupplier] = useState('ALL');
    const [showAddModal, setShowAddModal] = useState(false);
    const [editingExpiryId, setEditingExpiryId] = useState(null);
    const [editingBatchId, setEditingBatchId] = useState(null);
    const [tempExpiryDate, setTempExpiryDate] = useState('');
    const [toastMsg, setToastMsg] = useState('');
    const [selectedBatch, setSelectedBatch] = useState(null);
    const [confirmDeleteBatch, setConfirmDeleteBatch] = useState(null);
    const [setIsMenuOpen] = useState(false);

    // Bottom icon indicator: 'alerts' | 'search' | 'scan' | 'pending' | 'add'
    const [activeIndicator, setActiveIndicator] = useState(() => {
        try {
            const savedTab = localStorage.getItem('pharmascan_active_tab');
            return savedTab === 'alerts' || savedTab === 'search' || savedTab === 'pending'
                ? savedTab
                : 'alerts';
        } catch {
            return 'alerts';
        }
    });

    const indicatorIndex =
        {
            alerts: 0,
            search: 1,
            scan: 2,
            pending: 3,
            add: 4,
        }[activeIndicator] ?? 0;

    // AI Bill Scanner states
    const [isScanning, setIsScanning] = useState(false);
    const [scannedBill, setScannedBill] = useState(null);
    const [showScanSourceModal, setShowScanSourceModal] = useState(false);
    const cameraInputRef = useRef(null);
    const galleryInputRef = useRef(null);

    // Duplicate Merge Modal state
    const [duplicatePrompt, setDuplicatePrompt] = useState(null);

    // Form state for manual batch entry
    const [formData, setFormData] = useState({
        medicineName: '',
        batchNumber: '',
        expiryDate: '',
        qty: 1,
        bonusQty: 0,
        tradePrice: '',
        supplierName: SUPPLIER_POLICIES[3].name,
        returnWindowDays: 90,
        isCoolChain: false,
    });
    const [isOnline, setIsOnline] = useState(
        typeof navigator !== 'undefined' ? navigator.onLine : true,
    );
    const [licenseState, setLicenseState] = useState(() => initOrGetTrialState());
    const [showLicenseModal, setShowLicenseModal] = useState(false);

    useEffect(() => {
        if (licenseState.status === 'expired') {
            
            setShowLicenseModal(true);
        }
    }, [licenseState.status]);

    const isAppLocked = licenseState.status === 'expired';
    useEffect(() => {
        const onStatusChange = () => setIsOnline(navigator.onLine);
        window.addEventListener('online', onStatusChange);
        window.addEventListener('offline', onStatusChange);
        return () => {
            window.removeEventListener('online', onStatusChange);
            window.removeEventListener('offline', onStatusChange);
        };
    }, []);
    useEffect(() => {
        const interval = setInterval(() => {
            const nextState = initOrGetTrialState();
            setLicenseState((prev) => {
                if (
                    prev.status !== nextState.status ||
                    prev.minutesLeft !== nextState.minutesLeft ||
                    prev.daysLeft !== nextState.daysLeft
                ) {
                    return nextState;
                }
                return prev;
            });
        }, 5000);

        return () => clearInterval(interval);
    }, []);
    const isLight = theme === 'light';
    useEffect(() => {
        try {
            localStorage.setItem('pharmascan_theme', theme);
        } catch {
            // Ignore storage errors in restricted modes
        }
    }, [theme]);

    useEffect(() => {
        try {
            localStorage.setItem('pharmascan_active_tab', activeTab);
        } catch {
            // Ignore storage errors in restricted modes
        }
    }, [activeTab]);
    useEffect(() => {
        seedInitialData();
    }, []);

    const batches =
        useLiveQuery(() => db.batches.where('status').equals('active').toArray(), []) || [];
    const pendingScans =
        useLiveQuery(() => db.scanQueue.where('status').equals('pending').toArray(), []) || [];
    const returnedBatches =
        useLiveQuery(() => db.batches.where('status').equals('returned').toArray(), []) || [];

    const [showReturnHistory, setShowReturnHistory] = useState(false);
    const [historySupplier, setHistorySupplier] = useState('ALL');
    const [historySearch, setHistorySearch] = useState('');
    const [historyRange, setHistoryRange] = useState('ALL'); // 'ALL' | '7D' | '30D'
    const [confirmRestoreId, setConfirmRestoreId] = useState(null);
    const triggerToast = (msg) => {
        setToastMsg(msg);
        setTimeout(() => setToastMsg(''), 2800);
    };

    const openBatchDetails = (batch) => {
        setConfirmDeleteBatch(null);
        setSelectedBatch(batch);
        setIsMenuOpen(false);
    };

    const findActiveDuplicate = (medicineName, batchNumber, activeList = batches) => {
        const targetMed = normalizeMedName(medicineName);
        const targetBatch = normalizeBatchNo(batchNumber);
        if (!targetMed || !targetBatch || targetBatch === 'N/A') return null;

        return (
            activeList.find(
                (b) =>
                    b.status === 'active' &&
                    normalizeMedName(b.medicineName) === targetMed &&
                    normalizeBatchNo(b.batchNumber) === targetBatch,
            ) || null
        );
    };

    const mergeIntoExistingBatch = async (existing, incoming) => {
        const mergedQty = (Number(existing.qty) || 0) + (Number(incoming.qty) || 0);
        const mergedBonus = (Number(existing.bonusQty) || 0) + (Number(incoming.bonusQty) || 0);

        const updates = {
            qty: mergedQty,
            bonusQty: mergedBonus,
        };

        if (
            (existing.expiryDate === 'PENDING' || !existing.expiryDate) &&
            incoming.expiryDate &&
            incoming.expiryDate !== 'PENDING'
        ) {
            updates.expiryDate = incoming.expiryDate;
        }

        if (Number(incoming.tradePrice) > 0) {
            updates.tradePrice = Number(incoming.tradePrice);
        }

        if (incoming.isCoolChain) {
            updates.isCoolChain = true;
        }

        await db.batches.update(existing.id, updates);
    };

    const handleBillPhoto = async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';

        if (files.length === 0) {
            setActiveIndicator(activeTab);
            return;
        }

        setActiveIndicator('scan');
        setIsScanning(true);

        try {
            for (let idx = 0; idx < files.length; idx += 1) {
                const file = files[idx];
                const base64 = await compressImageToBase64(file, 960, 0.78);

                if (!navigator.onLine) {
                    await db.scanQueue.add({
                        imageBase64: base64,
                        createdAt: new Date().toISOString(),
                        status: 'pending',
                    });
                    triggerToast(
                        files.length > 1
                            ? `Offline: bill ${idx + 1}/${files.length} saved in scan queue`
                            : 'Offline: bill saved in scan queue',
                    );
                    continue;
                }

                try {
                    const parsed = await scanInvoiceImage(base64);
                    const validItems = (parsed.items || []).filter(
                        (item) => item && String(item.medicineName || '').trim().length > 0,
                    );

                    if (validItems.length === 0) {
                        const supplierInfo = parsed.supplierName ? ` (${parsed.supplierName})` : '';
                        triggerToast(
                            `No clear rows on bill ${idx + 1}${supplierInfo} — modal opened so you can add rows manually`,
                        );
                        setScannedBill({
                            ...parsed,
                            items: [],
                        });
                        break;
                    }

                    setScannedBill({
                        ...parsed,
                        items: validItems.map((i) => ({ ...i, checked: i.checked !== false })),
                    });

                    // Agar multiple files select ki gayi hain to pehla valid bill review modal mein khol kar ruk jao
                    // taake baqi files ka scannedBill overwrite na ho
                    if (files.length > 1 && idx < files.length - 1) {
                        triggerToast(
                            `Opened bill 1 of ${files.length} — scan remaining bills in smaller batches`,
                        );
                        break;
                    }
                } catch (err) {
                    const msg = String(err?.message || '');
                    if (msg.includes('429')) {
                        triggerToast(
                            'Scan limit reached for now — enter batch manually or retry shortly',
                        );
                        break;
                    } else if (msg.includes('503') || err?.name === 'AbortError') {
                        triggerToast('Scan took too long — enter batch manually or try again');
                    } else {
                        triggerToast('Cannot read bill — check connection or backend scanner');
                    }
                }
            }
        } finally {
            setIsScanning(false);
        }
    };

    const syncOfflineQueue = async () => {
        if (pendingScans.length === 0 || !navigator.onLine) return;
        setIsScanning(true);
        try {
            const first = pendingScans[0];
            const parsed = await scanInvoiceImage(first.imageBase64);
            await db.scanQueue.delete(first.id);

            const validItems = (parsed.items || []).filter(
                (item) => item && String(item.medicineName || '').trim().length > 0,
            );

            if (validItems.length === 0) {
                const supplierInfo = parsed.supplierName ? ` (${parsed.supplierName})` : '';
                triggerToast(
                    `No medicine rows found on queued bill${supplierInfo} — check photo or add manually`,
                );
                return;
            }

            setScannedBill({
                ...parsed,
                items: validItems.map((i) => ({ ...i, checked: i.checked !== false })),
            });
        } catch {
            triggerToast('Sync failed — please try again');
        } finally {
            setIsScanning(false);
        }
    };

    const confirmScannedBill = async () => {
        if (!scannedBill) return;
        const approvedItems = (scannedBill.items || [])
            .filter((i) => i.checked)
            .map((i) => ({
                medicineName: (i.medicineName || '').trim(),
                batchNumber: normalizeBatchNo(i.batchNumber || 'N/A'),
                expiryDate: i.expiryDate || 'PENDING',
                qty: Number(i.qty) || 1,
                bonusQty: Number(i.bonusQty) || 0,
                tradePrice: Number(i.tradePrice) || 0,
                supplierName: scannedBill.supplierName || 'Distributor',
                returnWindowDays: Number(scannedBill.returnWindowDays) || 90,
                isCoolChain: Boolean(i.isCoolChain),
                status: 'active',
            }));

        const freshBatches = await db.batches.where('status').equals('active').toArray();
        const cleanItems = [];
        const conflicts = [];

        for (const item of approvedItems) {
            const existing = findActiveDuplicate(item.medicineName, item.batchNumber, freshBatches);
            if (existing) {
                conflicts.push({ incoming: item, existing });
            } else {
                cleanItems.push(item);
            }
        }

        if (cleanItems.length > 0) {
            await db.batches.bulkAdd(cleanItems);
        }

        setScannedBill(null);

        if (conflicts.length > 0) {
            setDuplicatePrompt({ source: 'scan', conflicts });
            if (cleanItems.length > 0) {
                triggerToast(
                    `${cleanItems.length} added • ${conflicts.length} matching batch found`,
                );
            }
        } else if (cleanItems.length > 0) {
            triggerToast(`${cleanItems.length} items added to stock`);
        }
    };

    const handleMergeDuplicates = async () => {
        if (!duplicatePrompt) return;
        for (const { incoming, existing } of duplicatePrompt.conflicts) {
            const latestExisting = (await db.batches.get(existing.id)) || existing;
            await mergeIntoExistingBatch(latestExisting, incoming);
        }
        const count = duplicatePrompt.conflicts.length;
        setDuplicatePrompt(null);
        triggerToast(`Updated ${count} batch stock count`);
    };

    const enrichedBatches = useMemo(() => {
        return batches.map((item) => {
            const daysLeft = getDaysUntilExpiry(item.expiryDate);
            const isPendingExpiry = item.expiryDate === 'PENDING' || daysLeft === null;
            const isReturnDue = !isPendingExpiry && daysLeft <= item.returnWindowDays;
            const isExpired = !isPendingExpiry && daysLeft < 0;
            return {
                ...item,
                daysLeft,
                isPendingExpiry,
                isReturnDue,
                isExpired,
            };
        });
    }, [batches]);

    const returnAlerts = useMemo(() => {
        return enrichedBatches
            .filter((b) => b.isReturnDue)
            .filter((b) => selectedSupplier === 'ALL' || b.supplierName === selectedSupplier)
            .sort((a, b) => a.daysLeft - b.daysLeft);
    }, [enrichedBatches, selectedSupplier]);

    const pendingExpiryItems = useMemo(() => {
        return enrichedBatches.filter((b) => b.isPendingExpiry);
    }, [enrichedBatches]);

    const searchResults = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const filtered = enrichedBatches.filter(
            (b) =>
                !q ||
                b.medicineName.toLowerCase().includes(q) ||
                b.batchNumber.toLowerCase().includes(q) ||
                b.supplierName.toLowerCase().includes(q),
        );

        const groups = {};
        filtered.forEach((item) => {
            const key = normalizeMedName(item.medicineName);
            if (!groups[key]) groups[key] = [];
            groups[key].push(item);
        });

        const tagged = [];
        Object.values(groups).forEach((group) => {
            group.sort((a, b) => {
                if (a.isPendingExpiry) return 1;
                if (b.isPendingExpiry) return -1;
                return new Date(a.expiryDate) - new Date(b.expiryDate);
            });

            group.forEach((item, idx) => {
                let fefoTag = null;
                if (group.length > 1 && !item.isPendingExpiry) {
                    if (idx === 0) fefoTag = 'FIRST_OUT';
                    else if (idx === group.length - 1) fefoTag = 'LATEST';
                }
                tagged.push({ ...item, fefoTag });
            });
        });

        return tagged.sort((a, b) => a.medicineName.localeCompare(b.medicineName));
    }, [enrichedBatches, searchQuery]);

    const totalValue = useMemo(() => {
        return enrichedBatches.reduce(
            (sum, item) => sum + (Number(item.tradePrice) || 0) * (Number(item.qty) || 0),
            0,
        );
    }, [enrichedBatches]);
    const historySuppliers = useMemo(() => {
        const set = new Set(returnedBatches.map((b) => b.supplierName || 'Distributor'));
        return ['ALL', ...Array.from(set)];
    }, [returnedBatches]);

    const filteredReturnedBatches = useMemo(() => {
        const q = historySearch.trim().toLowerCase();
        const now = Date.now();
        const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
        const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

        return returnedBatches
            .filter((b) => {
                const supMatch =
                    historySupplier === 'ALL' ||
                    (b.supplierName || 'Distributor') === historySupplier;

                const textMatch =
                    !q ||
                    (b.medicineName || '').toLowerCase().includes(q) ||
                    (b.batchNumber || '').toLowerCase().includes(q) ||
                    (b.supplierName || '').toLowerCase().includes(q);

                let dateMatch = true;
                if (historyRange === '7D' || historyRange === '30D') {
                    if (!b.returnedAt) {
                        dateMatch = false;
                    } else {
                        const returnedTime = new Date(b.returnedAt).getTime();
                        const windowMs = historyRange === '7D' ? sevenDaysMs : thirtyDaysMs;
                        dateMatch = now - returnedTime <= windowMs;
                    }
                }

                return supMatch && textMatch && dateMatch;
            })
            .sort((a, b) => {
                const timeA = a.returnedAt ? new Date(a.returnedAt).getTime() : 0;
                const timeB = b.returnedAt ? new Date(b.returnedAt).getTime() : 0;
                return timeB - timeA;
            });
    }, [returnedBatches, historySupplier, historySearch, historyRange]);

    const totalReturnedCost = useMemo(() => {
        return filteredReturnedBatches.reduce(
            (sum, item) => sum + (Number(item.tradePrice) || 0) * (Number(item.qty) || 0),
            0,
        );
    }, [filteredReturnedBatches]);
    const markAsReturned = async (id, name) => {
        await db.batches.update(id, {
            status: 'returned',
            returnedAt: new Date().toISOString(),
        });
        triggerToast(`Marked returned: ${name}`);
    };

    const saveQuickExpiry = async (id) => {
        if (!tempExpiryDate) return;
        await db.batches.update(id, { expiryDate: tempExpiryDate });
        setEditingExpiryId(null);
        setTempExpiryDate('');
        triggerToast('Expiry date saved');
    };

    const resetManualForm = () => {
        setEditingBatchId(null);
        setFormData({
            medicineName: '',
            batchNumber: '',
            expiryDate: '',
            qty: '',
            bonusQty: '',
            tradePrice: '',
            supplierName: SUPPLIER_POLICIES[3].name,
            returnWindowDays: 90,
            isCoolChain: false,
        });
    };

    const handleEditBatch = (batch) => {
        if (!batch) return;
        setEditingBatchId(batch.id);
        setFormData({
            medicineName: batch.medicineName || '',
            batchNumber: batch.batchNumber || '',
            expiryDate: batch.expiryDate && batch.expiryDate !== 'PENDING' ? batch.expiryDate : '',
            qty: batch.qty ?? 1,
            bonusQty: batch.bonusQty ?? 0,
            tradePrice: batch.tradePrice ?? '',
            supplierName: batch.supplierName || SUPPLIER_POLICIES[3].name,
            returnWindowDays: batch.returnWindowDays ?? 90,
            isCoolChain: Boolean(batch.isCoolChain),
        });
        setShowAddModal(true);
        setActiveIndicator('add');
    };
    const handleDeleteBatch = async (id) => {
        if (!id) return;
        await db.batches.delete(id);
        triggerToast('Batch deleted from stock');
    };

    const handleAddBatch = async (e) => {
        e.preventDefault();
        if (!formData.medicineName.trim() || !formData.batchNumber.trim()) return;

        const recordData = {
            medicineName: formData.medicineName.trim(),
            batchNumber: normalizeBatchNo(formData.batchNumber),
            expiryDate: formData.expiryDate || 'PENDING',
            qty: Number(formData.qty) || 1,
            bonusQty: Number(formData.bonusQty) || 0,
            tradePrice: Number(formData.tradePrice) || 0,
            supplierName: formData.supplierName,
            returnWindowDays: Number(formData.returnWindowDays),
            isCoolChain: formData.isCoolChain,
            status: 'active',
        };

        if (editingBatchId) {
            await db.batches.update(editingBatchId, recordData);
            resetManualForm();
            setShowAddModal(false);
            setActiveIndicator(activeTab);
            triggerToast('Batch updated');
            return;
        }

        const existing = findActiveDuplicate(recordData.medicineName, recordData.batchNumber);
        if (existing) {
            setShowAddModal(false);
            resetManualForm();
            setActiveIndicator(activeTab);
            setDuplicatePrompt({
                source: 'manual',
                conflicts: [{ incoming: recordData, existing }],
            });
            return;
        }

        await db.batches.add(recordData);
        resetManualForm();
        setShowAddModal(false);
        setActiveIndicator(activeTab);
        triggerToast('Saved to store stock');
    };

    const shareReturnList = () => {
        if (returnAlerts.length === 0) return;
        const header = `*RETURN LIST (${selectedSupplier === 'ALL' ? 'All Suppliers' : selectedSupplier})*\nDate: ${new Date().toLocaleDateString()}\n\n`;
        const lines = returnAlerts
            .map(
                (item, idx) =>
                    `${idx + 1}. *${item.medicineName}*\n   Batch: ${item.batchNumber} • Exp: ${item.expiryDate} • Qty: ${item.qty + (item.bonusQty || 0)} • ${item.supplierName}`,
            )
            .join('\n\n');

        const fullText = header + lines;
        if (navigator.share) {
            navigator.share({ title: 'Pharmacy Return List', text: fullText }).catch(() => {});
        } else {
            navigator.clipboard.writeText(fullText);
            triggerToast('Return list copied for WhatsApp');
        }
    };
    const shareReturnHistory = () => {
        if (filteredReturnedBatches.length === 0) return;

        const rangeLabel =
            historyRange === '7D'
                ? 'Last 7 Days'
                : historyRange === '30D'
                  ? 'Last 30 Days'
                  : 'All Time';

        const header = `*RETURN HISTORY (${historySupplier === 'ALL' ? 'All Suppliers' : historySupplier} • ${rangeLabel})*\nItems: ${filteredReturnedBatches.length} • Total Cost: Rs. ${Math.round(totalReturnedCost).toLocaleString()}\n\n`;

        const lines = filteredReturnedBatches
            .map((item, idx) => {
                const itemCost = (Number(item.tradePrice) || 0) * (Number(item.qty) || 0);
                const retDate = item.returnedAt
                    ? new Date(item.returnedAt).toLocaleDateString('en-GB')
                    : '—';
                return `${idx + 1}. *${item.medicineName}* (Batch ${item.batchNumber})\n   Qty: ${item.qty}${item.bonusQty > 0 ? ` + ${item.bonusQty} free` : ''} • Exp: ${item.expiryDate || '—'} • Cost: Rs. ${Math.round(itemCost).toLocaleString()}\n   Supplier: ${item.supplierName || 'Distributor'} • Returned: ${retDate}`;
            })
            .join('\n\n');

        {
            filteredReturnedBatches.map((item) => (
                <div key={item.id} className="...">
                    <div className="flex items-center gap-2">
                        <span>{item.medicineName}</span>

                        {item.batchAgeTag === 'old' && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border border-amber-400/35 bg-amber-500/15 text-amber-300">
                                Old Batch
                            </span>
                        )}

                        {item.batchAgeTag === 'new' && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                                New Batch
                            </span>
                        )}
                    </div>
                </div>
            ));
        }
        const fullText = header + lines;
        if (navigator.share) {
            navigator.share({ title: 'Return History Summary', text: fullText }).catch(() => {});
        } else {
            navigator.clipboard.writeText(fullText);
            triggerToast('Return history copied for WhatsApp');
        }
    };
    const uniqueSuppliersInAlerts = useMemo(() => {
        const set = new Set(
            enrichedBatches.filter((b) => b.isReturnDue).map((b) => b.supplierName),
        );
        return ['ALL', ...Array.from(set)];
    }, [enrichedBatches]);

    return (
        <>
            <div
                className={`min-h-screen flex justify-center transition-colors ${
                    isThemeSwitching ? 'theme-switching' : ''
                } ${isLight ? 'bg-slate-100 text-slate-900' : 'bg-[#0c111d] text-slate-100'}`}
            >
                <div
                    className={`w-full max-w-md min-h-screen flex flex-col pb-28 relative border-x ${
                        isLight
                            ? 'bg-[#f8fafc] border-slate-200'
                            : 'bg-[#111827] border-slate-800/70'
                    }`}
                >
                    {toastMsg && (
                        <div
                            className={`fixed top-5 left-1/2 -translate-x-1/2 z-[60] text-xs font-semibold px-4 py-2.5 rounded-full shadow-xl border ${
                                isLight
                                    ? 'bg-slate-900 text-white border-slate-700'
                                    : 'bg-indigo-500 text-white border-indigo-300/30'
                            }`}
                        >
                            {toastMsg}
                        </div>
                    )}

                    {/* Header (Single clean action on top-right: Theme Switcher) */}
                    <header
                        className={`px-3.5 sm:px-4 pt-4 pb-3.5 border-b sticky top-0 z-20 ${
                            isLight
                                ? 'bg-white/95 border-slate-200/80'
                                : 'bg-[#141c2f]/95 border-slate-800/80'
                        }`}
                    >
                        <div className="flex items-start justify-between gap-2">
                            {/* Left: Logo + PharmaScan + single-line subtitle */}
                            <div className="flex items-center gap-2 min-w-0">
                                <div
                                    className={`w-9 h-9 rounded-2xl flex items-center justify-center border shrink-0 ${
                                        isLight
                                            ? 'bg-emerald-50 border-emerald-200'
                                            : 'bg-indigo-500/15 border-indigo-400/25'
                                    }`}
                                >
                                    <ShieldCheck
                                        className={`w-5 h-5 ${
                                            isLight ? 'text-emerald-600' : 'text-indigo-300'
                                        }`}
                                    />
                                </div>

                                <div className="min-w-0">
                                    <h1
                                        className={`text-base font-bold leading-tight truncate ${
                                            isLight ? 'text-slate-900' : 'text-white'
                                        }`}
                                    >
                                        PharmaScan
                                    </h1>
                                    <p
                                        className={`text-[11px] leading-snug mt-0.5 whitespace-nowrap ${
                                            isLight ? 'text-slate-500' : 'text-slate-400'
                                        }`}
                                    >
                                        Simple expiry &amp; stock helper
                                    </p>
                                </div>
                            </div>

                            {/* Right: Pill upar, Dark/Light button uske neeche right corner mein */}
                            <div className="flex flex-col items-end gap-1.5 shrink-0">
                                <span
                                    className={`inline-flex items-center gap-1 text-[10px] font-semibold pl-2 pr-1 py-0.5 rounded-full border shrink-0 whitespace-nowrap ${
                                        isOnline
                                            ? isLight
                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/20'
                                            : isLight
                                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                                              : 'bg-amber-500/15 text-amber-300 border-amber-400/20'
                                    }`}
                                >
                                    <span
                                        className={`w-1.5 h-1.5 rounded-full ${
                                            isOnline ? 'bg-emerald-500' : 'bg-amber-400'
                                        }`}
                                    />{' '}
                                    {isOnline ? 'Online' : 'Offline'}
                                    {isOnline && '\u00A0\u00A0&'}
                                    <span className="ml-0.75">
                                        <button
                                            type="button"
                                            onClick={() => setShowLicenseModal(true)}
                                            title="Trial status & license key"
                                            className={`inline-flex items-center text-[10px] font-semibold px-2 py-px rounded-full whitespace-nowrap cursor-pointer ${
                                                isLight
                                                    ? 'bg-amber-50 hover:bg-amber-100/80 text-amber-800 border border-amber-200/90'
                                                    : 'bg-amber-500/12 hover:bg-amber-500/20 text-amber-300 border border-amber-400/25'
                                            }`}
                                        >
                                            {licenseState?.daysLeft
                                                ? `Trial ${licenseState.daysLeft}d left`
                                                : '15 Days Trial'}
                                        </button>
                                    </span>
                                </span>

                                <button
                                    type="button"
                                    onClick={toggleTheme}
                                    className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-1 rounded-full border shrink-0 cursor-pointer transition active:scale-95 ${
                                        isLight
                                            ? 'bg-slate-100 hover:bg-slate-200/80 text-slate-700 border-slate-200'
                                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                    }`}
                                    title="Switch Light / Dark Theme"
                                >
                                    {isLight ? (
                                        <>
                                            <Moon className="w-3.5 h-3.5" /> Dark
                                        </>
                                    ) : (
                                        <>
                                            <Sun className="w-3.5 h-3.5 text-amber-300" /> Light
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>

                        {pendingScans.length > 0 && (
                            <button
                                type="button"
                                onClick={syncOfflineQueue}
                                className={`w-full mt-3 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 border cursor-pointer ${
                                    isLight
                                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                                        : 'bg-amber-500/15 border-amber-400/25 text-amber-200'
                                }`}
                            >
                                <span className="truncate">
                                    {pendingScans.length} scanned bill waiting to read
                                </span>
                                <span className="underline shrink-0">Read Now</span>
                            </button>
                        )}

                        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 mt-3.5">
                            <div
                                className={`min-w-0 rounded-2xl p-3 border ${
                                    isLight
                                        ? 'bg-[#f8fafc] border-slate-200/80'
                                        : 'bg-[#19233a] border-slate-800/80'
                                }`}
                            >
                                <p
                                    className={`text-xs truncate ${
                                        isLight ? 'text-slate-500' : 'text-slate-400'
                                    }`}
                                >
                                    Active Batches
                                </p>
                                <p
                                    className={`text-lg sm:text-xl font-bold mt-0.5 tabular-nums truncate ${
                                        isLight ? 'text-slate-900' : 'text-white'
                                    }`}
                                >
                                    {enrichedBatches.length}
                                </p>
                            </div>

                            <div
                                className={`min-w-0 rounded-2xl p-3 border ${
                                    isLight
                                        ? 'bg-[#f8fafc] border-slate-200/80'
                                        : 'bg-[#19233a] border-slate-800/80'
                                }`}
                            >
                                <p
                                    className={`text-xs truncate ${
                                        isLight ? 'text-slate-500' : 'text-slate-400'
                                    }`}
                                >
                                    Stock Cost
                                </p>
                                <p
                                    className={`text-lg sm:text-xl font-bold mt-0.5 tabular-nums truncate ${
                                        isLight ? 'text-slate-900' : 'text-white'
                                    }`}
                                >
                                    Rs. {Math.round(totalValue).toLocaleString()}
                                </p>
                            </div>
                        </div>
                    </header>

                    {/* Main Content */}
                    <main className="p-4 flex-1 space-y-3">
                        {activeTab === 'alerts' && (
                            <>
                                <div className="flex items-center justify-between gap-2">
                                    <div className="relative flex-1">
                                        <select
                                            value={selectedSupplier}
                                            onChange={(e) => setSelectedSupplier(e.target.value)}
                                            className={`w-full text-xs appearance-none rounded-xl pl-3 pr-8 py-2 border focus:outline-none ${
                                                isLight
                                                    ? 'bg-white border-slate-200 text-slate-700 focus:border-emerald-500'
                                                    : 'bg-[#182238] border-slate-700/80 text-slate-200 focus:border-indigo-400'
                                            }`}
                                        >
                                            {uniqueSuppliersInAlerts.map((sup) => (
                                                <option key={sup} value={sup}>
                                                    {sup === 'ALL' ? 'All Suppliers' : sup}
                                                </option>
                                            ))}
                                        </select>
                                        <svg
                                            className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 opacity-70"
                                            viewBox="0 0 20 20"
                                            fill="currentColor"
                                            aria-hidden="true"
                                        >
                                            <path
                                                fillRule="evenodd"
                                                d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                                                clipRule="evenodd"
                                            />
                                        </svg>
                                    </div>

                                    {returnAlerts.length > 0 && (
                                        <button
                                            onClick={shareReturnList}
                                            className={`px-3 py-2 rounded-xl text-white text-xs font-semibold flex items-center gap-1.5 active:scale-95 ${
                                                isLight ? 'bg-emerald-600' : 'bg-indigo-500'
                                            }`}
                                        >
                                            <Share2 className="w-3.5 h-3.5" /> Share
                                        </button>
                                    )}
                                </div>
                                <div className="flex items-center justify-end">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setConfirmRestoreId(null);
                                            setShowReturnHistory(true);
                                        }}
                                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-full border transition cursor-pointer active:scale-95 ${
                                            isLight
                                                ? 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 shadow-2xs'
                                                : 'bg-[#162035] hover:bg-[#1c2842] text-slate-200 border-slate-700/80'
                                        }`}
                                    >
                                        <Clock className="w-3.5 h-3.5" />
                                        <span>Return History ({returnedBatches.length})</span>
                                    </button>
                                </div>
                                {returnAlerts.length === 0 ? (
                                    <div
                                        className={`text-center py-12 rounded-2xl px-4 border ${
                                            isLight
                                                ? 'bg-white border-slate-200/80'
                                                : 'bg-[#162035] border-slate-800/80'
                                        }`}
                                    >
                                        <CheckCircle2
                                            className={`w-10 h-10 mx-auto mb-2 ${
                                                isLight ? 'text-emerald-600' : 'text-emerald-400'
                                            }`}
                                        />
                                        <p
                                            className={`text-sm font-semibold ${
                                                isLight ? 'text-slate-900' : 'text-white'
                                            }`}
                                        >
                                            Nothing Urgent to Return
                                        </p>
                                        <p
                                            className={`text-xs mt-1 ${
                                                isLight ? 'text-slate-500' : 'text-slate-400'
                                            }`}
                                        >
                                            Your stock is outside supplier return deadlines.
                                        </p>
                                    </div>
                                ) : (
                                    returnAlerts.map((med) => (
                                        <div
                                            key={med.id}
                                            className={`rounded-2xl p-4 flex items-center justify-between gap-3 border transition ${
                                                isLight
                                                    ? 'bg-white border-slate-200/90 hover:border-slate-300 shadow-xs'
                                                    : 'bg-[#162035] border-slate-800/80 hover:border-slate-700'
                                            }`}
                                        >
                                            <div
                                                role="button"
                                                tabIndex={0}
                                                onClick={() => openBatchDetails(med)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                        e.preventDefault();
                                                        openBatchDetails(med);
                                                    }
                                                }}
                                                className="space-y-1 min-w-0 flex-1 cursor-pointer active:opacity-85 transition"
                                            >
                                                <div className="flex items-center gap-1.5">
                                                    <h3
                                                        className={`text-sm font-semibold truncate ${
                                                            isLight
                                                                ? 'text-slate-900'
                                                                : 'text-white'
                                                        }`}
                                                    >
                                                        {med.medicineName}
                                                    </h3>
                                                    {med.isCoolChain && (
                                                        <Snowflake
                                                            className={`w-3.5 h-3.5 shrink-0 ${
                                                                isLight
                                                                    ? 'text-sky-600'
                                                                    : 'text-sky-400'
                                                            }`}
                                                        />
                                                    )}
                                                </div>
                                                <p
                                                    className={`text-xs ${
                                                        isLight
                                                            ? 'text-slate-600'
                                                            : 'text-slate-300'
                                                    }`}
                                                >
                                                    Batch {med.batchNumber} •{' '}
                                                    <strong>{med.qty + (med.bonusQty || 0)}</strong>{' '}
                                                    units • Exp {med.expiryDate}
                                                </p>
                                                <div className="flex items-center gap-2 pt-1 flex-wrap">
                                                    <span
                                                        className={`text-[11px] font-semibold border px-2.5 py-0.5 rounded-full ${
                                                            med.isExpired
                                                                ? isLight
                                                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                                    : 'bg-rose-500/15 text-rose-300 border-rose-400/25'
                                                                : isLight
                                                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                                  : 'bg-amber-500/15 text-amber-300 border-amber-400/25'
                                                        }`}
                                                    >
                                                        {med.isExpired
                                                            ? `Expired ${Math.abs(med.daysLeft)}d ago`
                                                            : `${med.daysLeft}d left`}
                                                    </span>
                                                    <span
                                                        className={`text-[11px] ${
                                                            isLight
                                                                ? 'text-slate-500'
                                                                : 'text-slate-400'
                                                        }`}
                                                    >
                                                        {med.supplierName}
                                                    </span>
                                                </div>
                                            </div>

                                            <button
                                                onClick={() =>
                                                    markAsReturned(med.id, med.medicineName)
                                                }
                                                className={`shrink-0 px-3 py-2 rounded-xl text-xs font-semibold border active:scale-95 ${
                                                    isLight
                                                        ? 'bg-slate-100 hover:bg-emerald-50 text-slate-800 hover:text-emerald-700 border-slate-200'
                                                        : 'bg-slate-800 hover:bg-emerald-500/20 text-slate-200 hover:text-emerald-300 border-slate-700'
                                                }`}
                                            >
                                                Returned
                                            </button>
                                        </div>
                                    ))
                                )}
                            </>
                        )}

                        {activeTab === 'search' && (
                            <>
                                <div className="relative">
                                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        placeholder="Search medicine or batch number..."
                                        className={`w-full rounded-2xl pl-10 pr-9 py-2.5 text-xs border focus:outline-none ${
                                            isLight
                                                ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400 focus:border-emerald-500'
                                                : 'bg-[#162035] border-slate-700/80 text-white placeholder-slate-400 focus:border-indigo-400'
                                        }`}
                                    />
                                    {searchQuery && (
                                        <button
                                            onClick={() => setSearchQuery('')}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                                        >
                                            <X className="w-4 h-4" />
                                        </button>
                                    )}
                                </div>

                                <div className="space-y-2.5">
                                    {searchResults.map((med) => (
                                        <div
                                            key={med.id}
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => openBatchDetails(med)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault();
                                                    openBatchDetails(med);
                                                }
                                            }}
                                            className={`rounded-2xl p-4 flex items-center justify-between gap-3 border cursor-pointer transition active:scale-[0.99] ${
                                                isLight
                                                    ? 'bg-white border-slate-200/90 hover:border-slate-300 shadow-xs'
                                                    : 'bg-[#162035] border-slate-800/80 hover:border-slate-700'
                                            }`}
                                        >
                                            <div className="space-y-1">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <h3
                                                        className={`text-sm font-semibold ${
                                                            isLight
                                                                ? 'text-slate-900'
                                                                : 'text-white'
                                                        }`}
                                                    >
                                                        {med.medicineName}
                                                    </h3>
                                                    {med.isCoolChain && (
                                                        <Snowflake
                                                            className={`w-3.5 h-3.5 ${
                                                                isLight
                                                                    ? 'text-sky-600'
                                                                    : 'text-sky-400'
                                                            }`}
                                                        />
                                                    )}
                                                    {med.fefoTag === 'FIRST_OUT' && (
                                                        <span
                                                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                                                isLight
                                                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                                    : 'bg-amber-500/15 text-amber-300 border-amber-400/25'
                                                            }`}
                                                        >
                                                            Use First
                                                        </span>
                                                    )}
                                                    {med.fefoTag === 'LATEST' && (
                                                        <span
                                                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                                                isLight
                                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25'
                                                            }`}
                                                        >
                                                            Newer Batch
                                                        </span>
                                                    )}
                                                    {med.isExpired ? (
                                                        <span
                                                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                                                isLight
                                                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                                    : 'bg-rose-500/15 text-rose-300 border-rose-400/25'
                                                            }`}
                                                        >
                                                            Expired
                                                        </span>
                                                    ) : med.isReturnDue ? (
                                                        <span
                                                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                                                isLight
                                                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                                    : 'bg-amber-500/15 text-amber-300 border-amber-400/25'
                                                            }`}
                                                        >
                                                            Return ({med.daysLeft}d)
                                                        </span>
                                                    ) : null}
                                                </div>
                                                <p
                                                    className={`text-xs ${
                                                        isLight
                                                            ? 'text-slate-600'
                                                            : 'text-slate-300'
                                                    }`}
                                                >
                                                    Batch {med.batchNumber} • Stock:{' '}
                                                    <strong
                                                        className={
                                                            isLight
                                                                ? 'text-slate-900'
                                                                : 'text-white'
                                                        }
                                                    >
                                                        {med.qty}
                                                        {med.bonusQty > 0
                                                            ? ` + ${med.bonusQty} free`
                                                            : ''}
                                                    </strong>
                                                </p>
                                                <p
                                                    className={`text-[11px] ${
                                                        isLight
                                                            ? 'text-slate-500'
                                                            : 'text-slate-400'
                                                    }`}
                                                >
                                                    {med.isPendingExpiry
                                                        ? 'Expiry not on bill'
                                                        : `Exp ${med.expiryDate} (${med.daysLeft}d)`}{' '}
                                                    - {med.supplierName}
                                                </p>
                                            </div>

                                            <div className="text-right shrink-0">
                                                <p
                                                    className={`text-xs font-bold ${
                                                        isLight ? 'text-slate-900' : 'text-white'
                                                    }`}
                                                >
                                                    Rs. {med.tradePrice}
                                                </p>
                                                <p className="text-[10px] text-slate-400">
                                                    per item
                                                </p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}

                        {activeTab === 'pending' && (
                            <div className="space-y-3">
                                <div
                                    className={`rounded-2xl p-3 text-xs flex items-start gap-2 border ${
                                        isLight
                                            ? 'bg-sky-50 border-sky-200/80 text-sky-900'
                                            : 'bg-indigo-500/10 border-indigo-400/25 text-indigo-200'
                                    }`}
                                >
                                    <AlertTriangle
                                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                                            isLight ? 'text-sky-600' : 'text-indigo-300'
                                        }`}
                                    />
                                    <p>
                                        Some bills show batch numbers without expiry. Add the expiry
                                        date from the box whenever handy.
                                    </p>
                                </div>

                                {pendingExpiryItems.length === 0 ? (
                                    <div
                                        className={`text-center py-10 rounded-2xl border ${
                                            isLight
                                                ? 'bg-white border-slate-200/80'
                                                : 'bg-[#162035] border-slate-800/80'
                                        }`}
                                    >
                                        <Sparkles
                                            className={`w-8 h-8 mx-auto mb-2 ${
                                                isLight ? 'text-emerald-600' : 'text-emerald-400'
                                            }`}
                                        />
                                        <p
                                            className={`text-xs font-medium ${
                                                isLight ? 'text-slate-700' : 'text-slate-300'
                                            }`}
                                        >
                                            Every batch has an expiry date
                                        </p>
                                    </div>
                                ) : (
                                    pendingExpiryItems.map((med) => (
                                        <div
                                            key={med.id}
                                            className={`rounded-2xl p-4 space-y-2.5 border transition ${
                                                isLight
                                                    ? 'bg-white border-slate-200/90 hover:border-slate-300 shadow-xs'
                                                    : 'bg-[#162035] border-slate-800/80 hover:border-slate-700'
                                            }`}
                                        >
                                            <div
                                                role="button"
                                                tabIndex={0}
                                                onClick={() => openBatchDetails(med)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                        e.preventDefault();
                                                        openBatchDetails(med);
                                                    }
                                                }}
                                                className="flex justify-between items-start gap-2 cursor-pointer active:opacity-85 transition"
                                            >
                                                <div>
                                                    <h3
                                                        className={`text-sm font-semibold ${
                                                            isLight
                                                                ? 'text-slate-900'
                                                                : 'text-white'
                                                        }`}
                                                    >
                                                        {med.medicineName}
                                                    </h3>
                                                    <p
                                                        className={`text-xs ${
                                                            isLight
                                                                ? 'text-slate-500'
                                                                : 'text-slate-400'
                                                        }`}
                                                    >
                                                        Batch {med.batchNumber} • {med.supplierName}
                                                    </p>
                                                </div>
                                                <span
                                                    className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${
                                                        isLight
                                                            ? 'bg-slate-100 text-slate-600'
                                                            : 'bg-slate-800 text-slate-300'
                                                    }`}
                                                >
                                                    {med.returnWindowDays}d return
                                                </span>
                                            </div>

                                            {editingExpiryId === med.id ? (
                                                <div className="flex items-center gap-2">
                                                    <input
                                                        type="date"
                                                        value={tempExpiryDate}
                                                        onChange={(e) =>
                                                            setTempExpiryDate(e.target.value)
                                                        }
                                                        className={`flex-1 rounded-xl px-3 py-1.5 text-xs border ${
                                                            isLight
                                                                ? 'bg-slate-50 border-slate-300 text-slate-900'
                                                                : 'bg-[#101726] border-slate-700 text-white'
                                                        }`}
                                                    />
                                                    <button
                                                        onClick={() => saveQuickExpiry(med.id)}
                                                        className={`px-3.5 py-1.5 rounded-xl text-white font-semibold text-xs ${
                                                            isLight
                                                                ? 'bg-emerald-600'
                                                                : 'bg-indigo-500'
                                                        }`}
                                                    >
                                                        Save
                                                    </button>
                                                </div>
                                            ) : (
                                                <button
                                                    onClick={() => {
                                                        setEditingExpiryId(med.id);
                                                        setTempExpiryDate('');
                                                    }}
                                                    className={`w-full py-2 rounded-xl text-xs font-semibold border ${
                                                        isLight
                                                            ? 'bg-sky-50 hover:bg-sky-100 text-sky-800 border-sky-200'
                                                            : 'bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-200 border-indigo-400/25'
                                                    }`}
                                                >
                                                    Add Box Expiry Date
                                                </button>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>
                        )}
                    </main>

                    {/* DUPLICATE BATCH MERGE MODAL */}
                    {duplicatePrompt && (
                        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-3">
                            <div
                                className={`w-full max-w-md max-h-[85vh] rounded-3xl p-4 flex flex-col gap-3 shadow-xl border ${
                                    isLight
                                        ? 'bg-white border-slate-200 text-slate-900'
                                        : 'bg-[#162035] border-slate-700 text-white'
                                }`}
                            >
                                <div
                                    className={`flex items-center justify-between border-b pb-2.5 ${
                                        isLight ? 'border-slate-100' : 'border-slate-800'
                                    }`}
                                >
                                    <div>
                                        <h2 className="text-sm font-bold">
                                            Same Batch Already in Stock (
                                            {duplicatePrompt.conflicts.length})
                                        </h2>
                                        <p
                                            className={`text-xs ${
                                                isLight ? 'text-slate-500' : 'text-slate-400'
                                            }`}
                                        >
                                            Add this quantity to your existing batch?
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setDuplicatePrompt(null)}
                                        className="text-slate-400"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>

                                <div className="overflow-y-auto space-y-2 pr-1">
                                    {duplicatePrompt.conflicts.map(
                                        ({ incoming, existing }, idx) => (
                                            <div
                                                key={idx}
                                                className={`p-3 rounded-2xl border space-y-1 ${
                                                    isLight
                                                        ? 'bg-slate-50 border-slate-200/80'
                                                        : 'bg-[#101726] border-slate-800'
                                                }`}
                                            >
                                                <p className="text-xs font-semibold">
                                                    {incoming.medicineName} • Batch{' '}
                                                    {incoming.batchNumber}
                                                </p>
                                                <p
                                                    className={`text-xs ${
                                                        isLight
                                                            ? 'text-slate-600'
                                                            : 'text-slate-300'
                                                    }`}
                                                >
                                                    In stock: <strong>{existing.qty}</strong> + New:{' '}
                                                    <strong
                                                        className={
                                                            isLight
                                                                ? 'text-emerald-700'
                                                                : 'text-emerald-300'
                                                        }
                                                    >
                                                        +{incoming.qty}
                                                    </strong>{' '}
                                                    ={' '}
                                                    <strong>
                                                        {(Number(existing.qty) || 0) +
                                                            (Number(incoming.qty) || 0)}
                                                    </strong>{' '}
                                                    units
                                                </p>
                                            </div>
                                        ),
                                    )}
                                </div>

                                <button
                                    type="button"
                                    onClick={handleMergeDuplicates}
                                    className={`w-full py-2.5 px-3 rounded-2xl text-white font-semibold text-xs flex items-center justify-center gap-1.5 active:scale-95 ${
                                        isLight ? 'bg-emerald-600' : 'bg-indigo-500'
                                    }`}
                                >
                                    <Layers className="w-4 h-4" /> Combine Stock
                                </button>
                            </div>
                        </div>
                    )}

                    {/* AI SCANNED BILL VERIFICATION MODAL */}
                    {scannedBill && (
                        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-3">
                            <div
                                className={`w-full max-w-md max-h-[85vh] rounded-3xl p-4 flex flex-col gap-3 shadow-xl border ${
                                    isLight
                                        ? 'bg-white border-slate-200 text-slate-900'
                                        : 'bg-[#162035] border-slate-700 text-white'
                                }`}
                            >
                                <div
                                    className={`flex items-center justify-between border-b pb-2.5 ${
                                        isLight ? 'border-slate-100' : 'border-slate-800'
                                    }`}
                                >
                                    <div>
                                        <h2 className="text-sm font-bold">
                                            {scannedBill.supplierName || 'Distributor'}
                                        </h2>
                                        <p
                                            className={`text-xs ${
                                                isLight ? 'text-emerald-700' : 'text-emerald-300'
                                            }`}
                                        >
                                            Return window: {scannedBill.returnWindowDays || 90} days
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setScannedBill(null)}
                                        className="text-slate-400"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>

                                <div className="overflow-y-auto space-y-2 pr-1">
                                    {(scannedBill.items || []).map((item, idx) => {
                                        const dupMatch = findActiveDuplicate(
                                            item.medicineName,
                                            item.batchNumber,
                                        );
                                        return (
                                            <div
                                                key={idx}
                                                onClick={() => {
                                                    const updated = scannedBill.items.map(
                                                        (row, rIdx) =>
                                                            rIdx === idx
                                                                ? { ...row, checked: !row.checked }
                                                                : row,
                                                    );
                                                    setScannedBill({
                                                        ...scannedBill,
                                                        items: updated,
                                                    });
                                                }}
                                                className={`p-3 rounded-2xl border flex items-center justify-between gap-2 cursor-pointer select-none ${
                                                    item.checked
                                                        ? isLight
                                                            ? 'bg-emerald-50/40 border-emerald-200'
                                                            : 'bg-[#101726] border-indigo-400/40'
                                                        : isLight
                                                          ? 'bg-slate-50 border-slate-200 opacity-55'
                                                          : 'bg-[#101726]/40 border-slate-800 opacity-55'
                                                }`}
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <p className="text-xs font-semibold truncate">
                                                            {item.medicineName}
                                                        </p>
                                                        {dupMatch && (
                                                            <span
                                                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                                                    isLight
                                                                        ? 'bg-amber-100 text-amber-800'
                                                                        : 'bg-amber-500/15 text-amber-300'
                                                                }`}
                                                            >
                                                                Already {dupMatch.qty} in stock
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p
                                                        className={`text-[11px] ${
                                                            isLight
                                                                ? 'text-slate-500'
                                                                : 'text-slate-400'
                                                        }`}
                                                    >
                                                        Batch {item.batchNumber} • Exp{' '}
                                                        {item.expiryDate} - Qty {item.qty}
                                                    </p>
                                                </div>
                                                <input
                                                    type="checkbox"
                                                    checked={Boolean(item.checked)}
                                                    readOnly
                                                    className={`w-4 h-4 shrink-0 ${
                                                        isLight
                                                            ? 'accent-emerald-600'
                                                            : 'accent-indigo-500'
                                                    }`}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>

                                <button
                                    type="button"
                                    onClick={confirmScannedBill}
                                    className={`w-full py-2.5 rounded-2xl text-white font-semibold text-xs active:scale-95 ${
                                        isLight ? 'bg-emerald-600' : 'bg-indigo-500'
                                    }`}
                                >
                                    Save Selected (
                                    {(scannedBill.items || []).filter((i) => i.checked).length})
                                </button>
                            </div>
                        </div>
                    )}

                    {showScanSourceModal && (
                        <div
                            onClick={() => {
                                setShowScanSourceModal(false);
                                setActiveIndicator(activeTab);
                            }}
                            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
                        >
                            <div
                                onClick={(e) => e.stopPropagation()}
                                className={`w-full max-w-md rounded-3xl p-4 space-y-3 shadow-2xl border ${
                                    isLight
                                        ? 'bg-white border-slate-200 text-slate-900'
                                        : 'bg-[#162035] border-slate-700 text-white'
                                }`}
                            >
                                <div
                                    className={`flex items-center justify-between border-b pb-2.5 ${
                                        isLight ? 'border-slate-100' : 'border-slate-800'
                                    }`}
                                >
                                    <div>
                                        <h2 className="text-sm font-bold">Scan Bill From</h2>
                                        <p
                                            className={`text-xs ${
                                                isLight ? 'text-slate-500' : 'text-slate-400'
                                            }`}
                                        >
                                            Take a fresh photo or pick from gallery / files
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowScanSourceModal(false);
                                            setActiveIndicator(activeTab);
                                        }}
                                        className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-500/10 transition cursor-pointer"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>

                                <div className="grid grid-cols-2 gap-3 pt-1">
                                    {/* Direct Camera Option */}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowScanSourceModal(false);
                                            setTimeout(() => cameraInputRef.current?.click(), 50);
                                        }}
                                        className={`rounded-2xl p-4 border flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition active:scale-95 ${
                                            isLight
                                                ? 'bg-emerald-50/70 hover:bg-emerald-50 border-emerald-200 text-emerald-900'
                                                : 'bg-[#101726] hover:bg-[#151e30] border-slate-700 text-white'
                                        }`}
                                    >
                                        <Camera
                                            className={`w-6 h-6 ${
                                                isLight ? 'text-emerald-600' : 'text-indigo-300'
                                            }`}
                                        />
                                        <span className="text-xs font-bold">Camera</span>
                                        <span
                                            className={`text-[10px] ${
                                                isLight ? 'text-slate-500' : 'text-slate-400'
                                            }`}
                                        >
                                            Snap bill now
                                        </span>
                                    </button>

                                    {/* Gallery / Files Option */}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowScanSourceModal(false);
                                            setTimeout(() => galleryInputRef.current?.click(), 50);
                                        }}
                                        className={`rounded-2xl p-4 border flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition active:scale-95 ${
                                            isLight
                                                ? 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-900'
                                                : 'bg-[#101726] hover:bg-[#151e30] border-slate-700 text-white'
                                        }`}
                                    >
                                        <Package
                                            className={`w-6 h-6 ${
                                                isLight ? 'text-sky-600' : 'text-sky-400'
                                            }`}
                                        />
                                        <span className="text-xs font-bold">Gallery & Files</span>
                                        <span
                                            className={`text-[10px] ${
                                                isLight ? 'text-slate-500' : 'text-slate-400'
                                            }`}
                                        >
                                            Choose saved pic/file
                                        </span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* MANUAL ADD / EDIT BATCH MODAL */}
                    {showAddModal && (
                        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-3">
                            <form
                                onSubmit={handleAddBatch}
                                className={`w-full max-w-md rounded-3xl p-4 space-y-3 shadow-xl border ${
                                    isLight
                                        ? 'bg-white border-slate-200 text-slate-900'
                                        : 'bg-[#162035] border-slate-700 text-white'
                                }`}
                            >
                                <div
                                    className={`flex items-center justify-between border-b pb-2.5 ${
                                        isLight ? 'border-slate-100' : 'border-slate-800'
                                    }`}
                                >
                                    <h2 className="text-sm font-bold flex items-center gap-1.5">
                                        <Package
                                            className={`w-4 h-4 ${
                                                isLight ? 'text-emerald-600' : 'text-indigo-300'
                                            }`}
                                        />{' '}
                                        {editingBatchId
                                            ? 'Edit Medicine Batch'
                                            : 'Add Medicine Batch'}
                                    </h2>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            resetManualForm();
                                            setShowAddModal(false);
                                            setActiveIndicator(activeTab);
                                        }}
                                        className="text-slate-400 p-1 rounded-lg hover:bg-slate-500/10 transition cursor-pointer"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>

                                <div>
                                    <label
                                        className={`text-xs ${
                                            isLight ? 'text-slate-600' : 'text-slate-400'
                                        }`}
                                    >
                                        Medicine Name
                                    </label>
                                    <input
                                        required
                                        type="text"
                                        placeholder="e.g. Augmentin 625mg Tab"
                                        value={formData.medicineName}
                                        onChange={(e) =>
                                            setFormData({
                                                ...formData,
                                                medicineName: e.target.value,
                                            })
                                        }
                                        className={`w-full mt-1 rounded-xl px-3 py-2 text-xs border ${
                                            isLight
                                                ? 'bg-slate-50 border-slate-200 text-slate-900'
                                                : 'bg-[#101726] border-slate-700 text-white'
                                        }`}
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-2.5">
                                    <div>
                                        <label
                                            className={`text-xs ${
                                                isLight ? 'text-slate-600' : 'text-slate-400'
                                            }`}
                                        >
                                            Batch Number
                                        </label>
                                        <input
                                            required
                                            type="text"
                                            placeholder="e.g. 164095"
                                            value={formData.batchNumber}
                                            onChange={(e) =>
                                                setFormData({
                                                    ...formData,
                                                    batchNumber: e.target.value,
                                                })
                                            }
                                            className={`w-full mt-1 rounded-xl px-3 py-2 text-xs border ${
                                                isLight
                                                    ? 'bg-slate-50 border-slate-200 text-slate-900'
                                                    : 'bg-[#101726] border-slate-700 text-white'
                                            }`}
                                        />
                                    </div>
                                    <div>
                                        <label
                                            className={`text-xs ${
                                                isLight ? 'text-slate-600' : 'text-slate-400'
                                            }`}
                                        >
                                            Expiry Date
                                        </label>
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            maxLength={10}
                                            placeholder="dd/mm/yyyy"
                                            value={formData.expiryDate}
                                            onChange={(e) => {
                                                const digits = e.target.value
                                                    .replace(/\D/g, '')
                                                    .slice(0, 8);
                                                let formatted = digits;
                                                if (digits.length > 4) {
                                                    formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
                                                } else if (digits.length > 2) {
                                                    formatted = `${digits.slice(0, 2)}/${digits.slice(2)}`;
                                                }
                                                setFormData({
                                                    ...formData,
                                                    expiryDate: formatted,
                                                });
                                            }}
                                            className={`w-full mt-1 rounded-xl px-3 py-2 text-xs border ${
                                                isLight
                                                    ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                                                    : 'bg-[#101726] border-slate-700 text-white placeholder:text-slate-500'
                                            }`}
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-3 gap-2">
                                    <div>
                                        <label className="block text-[11px] font-medium mb-1 opacity-80">
                                            Qty
                                        </label>
                                        <input
                                            type="number"
                                            min="1"
                                            placeholder="0"
                                            aria-label="Qty"
                                            value={formData.qty}
                                            onChange={(e) =>
                                                setFormData({ ...formData, qty: e.target.value })
                                            }
                                            className={`no-spinner w-full rounded-xl px-2.5 py-2 text-xs border ${
                                                isLight
                                                    ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                                                    : 'bg-[#101726] border-slate-700 text-white placeholder:text-slate-500'
                                            }`}
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-medium mb-1 opacity-80">
                                            Free Qty
                                        </label>
                                        <input
                                            type="number"
                                            min="0"
                                            placeholder="0"
                                            aria-label="Free Qty"
                                            value={formData.bonusQty}
                                            onChange={(e) =>
                                                setFormData({
                                                    ...formData,
                                                    bonusQty: e.target.value,
                                                })
                                            }
                                            className={`no-spinner w-full rounded-xl px-2.5 py-2 text-xs border ${
                                                isLight
                                                    ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                                                    : 'bg-[#101726] border-slate-700 text-white placeholder:text-slate-500'
                                            }`}
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-medium mb-1 opacity-80">
                                            Cost (Rs.)
                                        </label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            placeholder="0"
                                            aria-label="Cost (Rs.)"
                                            value={formData.tradePrice}
                                            onChange={(e) =>
                                                setFormData({
                                                    ...formData,
                                                    tradePrice: e.target.value,
                                                })
                                            }
                                            className={`no-spinner w-full rounded-xl px-2.5 py-2 text-xs border ${
                                                isLight
                                                    ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                                                    : 'bg-[#101726] border-slate-700 text-white placeholder:text-slate-500'
                                            }`}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label
                                        className={`text-xs ${
                                            isLight ? 'text-slate-600' : 'text-slate-400'
                                        }`}
                                    >
                                        Supplier
                                    </label>
                                    <div className="relative mt-1">
                                        <select
                                            value={formData.supplierName}
                                            onChange={(e) => {
                                                const policy = SUPPLIER_POLICIES.find(
                                                    (p) => p.name === e.target.value,
                                                );
                                                setFormData({
                                                    ...formData,
                                                    supplierName: e.target.value,
                                                    returnWindowDays: policy ? policy.days : 90,
                                                });
                                            }}
                                            className={`w-full appearance-none rounded-xl pl-3 pr-9 py-2 text-xs border ${
                                                isLight
                                                    ? 'bg-slate-50 border-slate-200 text-slate-900'
                                                    : 'bg-[#101726] border-slate-700 text-white'
                                            }`}
                                        >
                                            {SUPPLIER_POLICIES.map((p) => (
                                                <option key={p.name} value={p.name}>
                                                    {p.name} — {p.label}
                                                </option>
                                            ))}
                                        </select>
                                        <svg
                                            className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 opacity-70"
                                            viewBox="0 0 20 20"
                                            fill="currentColor"
                                            aria-hidden="true"
                                        >
                                            <path
                                                fillRule="evenodd"
                                                d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                                                clipRule="evenodd"
                                            />
                                        </svg>
                                    </div>
                                </div>

                                <label
                                    className={`flex items-center gap-2 text-xs pt-1 ${
                                        isLight ? 'text-slate-700' : 'text-slate-300'
                                    }`}
                                >
                                    <input
                                        type="checkbox"
                                        checked={formData.isCoolChain}
                                        onChange={(e) =>
                                            setFormData({
                                                ...formData,
                                                isCoolChain: e.target.checked,
                                            })
                                        }
                                        className="rounded border-slate-400"
                                    />
                                    <Snowflake
                                        className={`w-3.5 h-3.5 ${
                                            isLight ? 'text-sky-600' : 'text-sky-400'
                                        }`}
                                    />{' '}
                                    Keep in fridge (Cool Chain)
                                </label>

                                <button
                                    type="submit"
                                    className={`w-full py-2.5 rounded-2xl text-white font-semibold text-xs active:scale-95 ${
                                        isLight ? 'bg-emerald-600' : 'bg-indigo-500'
                                    }`}
                                >
                                    {editingBatchId ? 'Update Batch' : 'Save Batch'}
                                </button>
                            </form>
                        </div>
                    )}

                    {/* iPHONE-STYLE 90% FLOATING GLASS FOOTER WITH BOTTOM 40% ICON-SIZED INDICATOR */}
                    <footer
                        className={`fixed bottom-3 left-1/2 -translate-x-1/2 w-[90%] max-w-105 min-h-20 rounded-3xl backdrop-blur-xl border shadow-lg z-30 transition-colors flex flex-col justify-center px-1.5 py-2 ${
                            isLight
                                ? 'bg-white/85 border-slate-300/80 shadow-slate-900/10'
                                : 'bg-[#141c2f]/85 border-slate-600/40 shadow-black/40'
                        }`}
                    >
                        <div className="grid grid-cols-5 items-center">
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab('alerts');
                                    setActiveIndicator('alerts');
                                }}
                                className={`flex flex-col items-center justify-center py-1 rounded-2xl text-[11px] font-medium transition-colors ${
                                    activeTab === 'alerts'
                                        ? isLight
                                            ? 'text-emerald-700'
                                            : 'text-indigo-300'
                                        : isLight
                                          ? 'text-slate-500'
                                          : 'text-slate-400'
                                }`}
                            >
                                <Clock className="w-5 h-5 mb-1" />
                                <span>Returns</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab('search');
                                    setActiveIndicator('search');
                                }}
                                className={`flex flex-col items-center justify-center py-1 rounded-2xl text-[11px] font-medium transition-colors ${
                                    activeTab === 'search'
                                        ? isLight
                                            ? 'text-emerald-700'
                                            : 'text-indigo-300'
                                        : isLight
                                          ? 'text-slate-500'
                                          : 'text-slate-400'
                                }`}
                            >
                                <Search className="w-5 h-5 mb-1" />
                                <span>Search</span>
                            </button>

                            {/* Center Scan Icon (Same Size & Position) */}
                            <button
                                type="button"
                                disabled={isScanning}
                                onClick={() => {
                                    if (isScanning) return;
                                    setActiveIndicator('scan');
                                    setShowScanSourceModal(true);
                                }}
                                className={`flex flex-col items-center justify-center py-1 rounded-2xl text-[11px] font-medium select-none transition-colors cursor-pointer ${
                                    isScanning
                                        ? isLight
                                            ? 'text-emerald-700 opacity-80'
                                            : 'text-indigo-300 opacity-80'
                                        : isLight
                                          ? 'text-slate-700 hover:text-emerald-700'
                                          : 'text-slate-200 hover:text-indigo-300'
                                }`}
                            >
                                {isScanning ? (
                                    <Loader2 className="w-5 h-5 mb-1 animate-spin" />
                                ) : (
                                    <Camera className="w-5 h-5 mb-1" />
                                )}
                                <span>{isScanning ? 'Reading' : 'Scan'}</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab('pending');
                                    setActiveIndicator('pending');
                                }}
                                className={`flex flex-col items-center justify-center py-1 rounded-2xl text-[11px] font-medium transition-colors ${
                                    activeTab === 'pending'
                                        ? isLight
                                            ? 'text-emerald-700'
                                            : 'text-indigo-300'
                                        : isLight
                                          ? 'text-slate-500'
                                          : 'text-slate-400'
                                }`}
                            >
                                <Calendar className="w-5 h-5 mb-1" />
                                <span>No-Exp</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    resetManualForm();
                                    setShowAddModal(true);
                                    setActiveIndicator('add');
                                }}
                                className={`flex flex-col items-center justify-center py-1 rounded-2xl text-[11px] font-medium transition-colors ${
                                    isLight
                                        ? 'text-slate-500 hover:text-slate-800'
                                        : 'text-slate-400 hover:text-slate-200'
                                }`}
                            >
                                <Plus className="w-5 h-5 mb-1" />
                                <span>Add</span>
                            </button>
                        </div>

                        {/* Bottom Indicator Bar: Wider (68% of slot) with pure smooth left/right slide */}
                        <div className="relative h-1 w-full -mt-2">
                            <div
                                style={{
                                    width: '20%',
                                    transform: `translateX(${indicatorIndex * 100}%)`,
                                    transition: 'transform 0.35s cubic-bezier(0.25, 0.8, 0.25, 1)',
                                    willChange: 'transform',
                                }}
                                className="flex justify-center"
                            >
                                <span
                                    className={`block w-[68%] h-0.75 mt-2.5 rounded-full transition-colors duration-200 ${
                                        isLight ? 'bg-emerald-600' : 'bg-indigo-400'
                                    }`}
                                />
                            </div>
                        </div>
                    </footer>
                </div>

                <LicenseLockModal
                    isLight={isLight}
                    isOpen={showLicenseModal || isAppLocked}
                    canDismiss={!isAppLocked}
                    reason={
                        isAppLocked
                            ? licenseState.reason || 'Your trial period has ended.'
                            : 'Enter your license key to activate full access.'
                    }
                    onClose={() => {
                        if (!isAppLocked) setShowLicenseModal(false);
                    }}
                    onUnlocked={(nextState) => {
                        setLicenseState(nextState || initOrGetTrialState());
                        setShowLicenseModal(false);
                        triggerToast('App unlocked');
                    }}
                />
            </div>

            {selectedBatch && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
                    <div
                        className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl ${
                            isLight
                                ? 'bg-white border-slate-200 text-slate-900'
                                : 'bg-[#0f1624] border-slate-800 text-white'
                        }`}
                    >
                        <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-700/40">
                            <div className="min-w-0">
                                <h3 className="text-base font-bold leading-snug truncate">
                                    {selectedBatch.name || selectedBatch.medicineName}
                                </h3>
                                <p className="text-xs opacity-70 mt-0.5">
                                    Batch: {selectedBatch.batchNumber || '—'}
                                </p>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setConfirmDeleteBatch(null);
                                        handleEditBatch(selectedBatch);
                                        setSelectedBatch(null);
                                    }}
                                    title="Edit"
                                    aria-label="Edit batch"
                                    className="p-2.5 rounded-xl border border-slate-700/40 hover:bg-indigo-500/15 text-indigo-400 transition cursor-pointer"
                                >
                                    <svg
                                        className="w-4 h-4"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                    >
                                        <path d="M12 20h9" />
                                        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
                                    </svg>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBatch(selectedBatch)}
                                    title="Delete"
                                    aria-label="Delete batch"
                                    className="p-2.5 rounded-xl border border-rose-500/30 hover:bg-rose-500/15 text-rose-400 transition cursor-pointer"
                                >
                                    <svg
                                        className="w-4 h-4"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                    >
                                        <polyline points="3 6 5 6 21 6" />
                                        <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                        <path d="M10 11v6" />
                                        <path d="M14 11v6" />
                                        <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                                    </svg>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => {
                                        setConfirmDeleteBatch(null);
                                        setSelectedBatch(null);
                                    }}
                                    title="Close"
                                    aria-label="Close details"
                                    className="ml-1 p-2.5 rounded-xl border border-slate-700/40 hover:bg-slate-500/15 opacity-85 hover:opacity-100 transition cursor-pointer flex items-center justify-center leading-none"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        {confirmDeleteBatch && confirmDeleteBatch.id === selectedBatch.id && (
                            <div
                                className={`mt-3.5 p-3.5 rounded-xl border space-y-3 ${
                                    isLight
                                        ? 'bg-rose-50 border-rose-200 text-rose-950'
                                        : 'bg-rose-500/10 border-rose-500/30 text-rose-100'
                                }`}
                            >
                                <div className="space-y-0.5">
                                    <p className="text-xs font-bold">
                                        Delete this batch? Are you sure?
                                    </p>
                                    <p className="text-[11px] opacity-80">
                                        <strong>
                                            {confirmDeleteBatch.name ||
                                                confirmDeleteBatch.medicineName}
                                        </strong>{' '}
                                        (Batch {confirmDeleteBatch.batchNumber || '—'}) It will be
                                        permanently removed from stock.
                                    </p>
                                </div>

                                <div className="flex items-center justify-end gap-2.5">
                                    <button
                                        type="button"
                                        onClick={() => setConfirmDeleteBatch(null)}
                                        className={`px-4 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                                            isLight
                                                ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                                                : 'bg-[#131b2c] border-slate-700 text-slate-200 hover:bg-slate-800'
                                        }`}
                                    >
                                        No
                                    </button>

                                    <button
                                        type="button"
                                        onClick={async () => {
                                            const targetId = confirmDeleteBatch.id;
                                            setConfirmDeleteBatch(null);
                                            await handleDeleteBatch(targetId);
                                            setSelectedBatch(null);
                                        }}
                                        className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer"
                                    >
                                        Yes, Delete
                                    </button>
                                </div>
                            </div>
                        )}

                        <div className="mt-4 space-y-2.5 text-xs">
                            <div className="flex justify-between gap-4">
                                <span className="opacity-65">Expiry Date</span>
                                <span className="font-semibold">
                                    {selectedBatch.expiryDate || '—'}
                                </span>
                            </div>
                            <div className="flex justify-between gap-4">
                                <span className="opacity-65">Quantity / Bonus</span>
                                <span className="font-semibold">
                                    {selectedBatch.qty ?? 0}
                                    {selectedBatch.bonusQty
                                        ? ` (+${selectedBatch.bonusQty} free)`
                                        : ''}
                                </span>
                            </div>
                            <div className="flex justify-between gap-4">
                                <span className="opacity-65">Cost (Rs.)</span>
                                <span className="font-semibold">
                                    Rs. {selectedBatch.tradePrice ?? 0}
                                </span>
                            </div>
                            <div className="flex justify-between gap-4">
                                <span className="opacity-65">Supplier</span>
                                <span className="font-semibold text-right">
                                    {selectedBatch.supplierName || '—'}
                                </span>
                            </div>
                            <div className="flex justify-between gap-4">
                                <span className="opacity-65">Return Window</span>
                                <span className="font-semibold">
                                    {selectedBatch.returnWindowDays
                                        ? `${selectedBatch.returnWindowDays} days`
                                        : '—'}
                                </span>
                            </div>
                            <div className="flex justify-between gap-4">
                                <span className="opacity-65">Cool Chain</span>
                                <span className="font-semibold">
                                    {selectedBatch.isCoolChain ? 'Yes (Fridge)' : 'No'}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {showReturnHistory && (
                <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-3">
                    <div
                        className={`w-full max-w-md max-h-[85vh] rounded-3xl p-4 flex flex-col gap-3 shadow-2xl border ${
                            isLight
                                ? 'bg-white border-slate-200 text-slate-900'
                                : 'bg-[#111827] border-slate-700 text-white'
                        }`}
                    >
                        {/* Header */}
                        <div
                            className={`flex items-center justify-between border-b pb-2.5 ${
                                isLight ? 'border-slate-200' : 'border-slate-800'
                            }`}
                        >
                            <div>
                                <h2 className="text-sm font-bold">Return History</h2>
                                <p
                                    className={`text-xs ${
                                        isLight ? 'text-slate-500' : 'text-slate-400'
                                    }`}
                                >
                                    Past returned batches & supplier credit value
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    setConfirmRestoreId(null);
                                    setShowReturnHistory(false);
                                }}
                                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-500/10 transition cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Total Count + Total Return Cost Summary */}
                        <div className="grid grid-cols-2 gap-2.5">
                            <div
                                className={`rounded-2xl p-3 border ${
                                    isLight
                                        ? 'bg-slate-50 border-slate-200/80'
                                        : 'bg-[#162035] border-slate-800'
                                }`}
                            >
                                <p
                                    className={`text-[11px] ${
                                        isLight ? 'text-slate-500' : 'text-slate-400'
                                    }`}
                                >
                                    Returned Items
                                </p>
                                <p className="text-base font-bold mt-0.5">
                                    {filteredReturnedBatches.length}
                                </p>
                            </div>
                            <div
                                className={`rounded-2xl p-3 border ${
                                    isLight
                                        ? 'bg-slate-50 border-slate-200/80'
                                        : 'bg-[#162035] border-slate-800'
                                }`}
                            >
                                <p
                                    className={`text-[11px] ${
                                        isLight ? 'text-slate-500' : 'text-slate-400'
                                    }`}
                                >
                                    Total Return Cost
                                </p>
                                <p
                                    className={`text-base font-bold mt-0.5 ${
                                        isLight ? 'text-emerald-700' : 'text-emerald-300'
                                    }`}
                                >
                                    Rs. {Math.round(totalReturnedCost).toLocaleString()}
                                </p>
                            </div>
                        </div>

                        {/* Supplier Filter */}
                        <div className="relative mt-1">
                            <select
                                value={historySupplier}
                                onChange={(e) => setHistorySupplier(e.target.value)}
                                className={`w-full text-xs appearance-none rounded-xl pl-3 pr-8 py-2 border focus:outline-none ${
                                    isLight
                                        ? 'bg-white border-slate-200 text-slate-700 focus:border-emerald-500'
                                        : 'bg-[#182238] border-slate-700/80 text-slate-200 focus:border-indigo-400'
                                }`}
                            >
                                {historySuppliers.map((sup) => (
                                    <option key={sup} value={sup}>
                                        {sup === 'ALL' ? 'All Suppliers' : sup}
                                    </option>
                                ))}
                            </select>
                            <svg
                                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 opacity-70"
                                viewBox="0 0 20 20"
                                fill="currentColor"
                                aria-hidden="true"
                            >
                                <path
                                    fillRule="evenodd"
                                    d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                                    clipRule="evenodd"
                                />
                            </svg>
                        </div>
                        {/* Search + Date Filter Pills + WhatsApp Share */}
                        <div className="space-y-2">
                            <div className="relative">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={historySearch}
                                    onChange={(e) => setHistorySearch(e.target.value)}
                                    placeholder="Search medicine, batch, or supplier..."
                                    className={`w-full rounded-xl pl-8 pr-8 py-2 text-xs border focus:outline-none ${
                                        isLight
                                            ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400 focus:border-emerald-500'
                                            : 'bg-[#162035] border-slate-700/80 text-white placeholder-slate-400 focus:border-indigo-400'
                                    }`}
                                />
                                {historySearch && (
                                    <button
                                        type="button"
                                        onClick={() => setHistorySearch('')}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>

                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-1.5">
                                    {[
                                        { id: 'ALL', label: 'All' },
                                        { id: '7D', label: 'Last 7d' },
                                        { id: '30D', label: 'Last 30d' },
                                    ].map((opt) => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setHistoryRange(opt.id)}
                                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                                                historyRange === opt.id
                                                    ? isLight
                                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                                        : 'bg-indigo-500 text-white border-indigo-500'
                                                    : isLight
                                                      ? 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                                      : 'bg-[#162035] text-slate-300 border-slate-700 hover:bg-[#1c2842]'
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>

                                {filteredReturnedBatches.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={shareReturnHistory}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-white transition cursor-pointer active:scale-95 ${
                                            isLight ? 'bg-emerald-600' : 'bg-indigo-500'
                                        }`}
                                    >
                                        <Share2 className="w-3 h-3" />
                                        <span>Share</span>
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Returned List */}
                        <div className="overflow-y-auto space-y-2.5 pr-1 flex-1">
                            {filteredReturnedBatches.length === 0 ? (
                                <div
                                    className={`text-center py-8 rounded-2xl border text-xs ${
                                        isLight
                                            ? 'bg-slate-50 border-slate-200 text-slate-500'
                                            : 'bg-[#162035] border-slate-800 text-slate-400'
                                    }`}
                                >
                                    No returned batches recorded yet.
                                </div>
                            ) : (
                                filteredReturnedBatches.map((item) => {
                                    const itemCost =
                                        (Number(item.tradePrice) || 0) * (Number(item.qty) || 0);
                                    const formattedDate = item.returnedAt
                                        ? new Date(item.returnedAt)
                                              .toLocaleString('en-US', {
                                                  day: '2-digit',
                                                  month: '2-digit',
                                                  year: 'numeric',
                                                  hour: '2-digit',
                                                  minute: '2-digit',
                                                  hour12: true,
                                              })
                                              .replace(/\b(am|pm)\b/i, (m) => m.toUpperCase())
                                        : 'Date not recorded';

                                    return (
                                        <div
                                            key={item.id}
                                            className={`rounded-2xl p-3.5 border space-y-2 ${
                                                isLight
                                                    ? 'bg-white border-slate-200'
                                                    : 'bg-[#162035] border-slate-800'
                                            }`}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <p className="text-xs font-bold truncate">
                                                        {item.medicineName}
                                                    </p>
                                                    {item.isCoolChain && (
                                                        <Snowflake
                                                            className={`w-3.5 h-3.5 shrink-0 ${
                                                                isLight
                                                                    ? 'text-sky-600'
                                                                    : 'text-sky-400'
                                                            }`}
                                                        />
                                                    )}
                                                    {item.expiryDate &&
                                                        item.expiryDate !== 'PENDING' && (
                                                            <span
                                                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                                                    (getDaysUntilExpiry(
                                                                        item.expiryDate,
                                                                    ) ?? 999) < 0
                                                                        ? isLight
                                                                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                                            : 'bg-rose-500/15 text-rose-300 border-rose-400/25'
                                                                        : (getDaysUntilExpiry(
                                                                                item.expiryDate,
                                                                            ) ?? 999) <=
                                                                            (Number(
                                                                                item.returnWindowDays,
                                                                            ) || 90)
                                                                          ? isLight
                                                                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                                              : 'bg-amber-500/15 text-amber-300 border-amber-400/25'
                                                                          : isLight
                                                                            ? 'bg-slate-100 text-slate-600 border-slate-200'
                                                                            : 'bg-slate-800 text-slate-300 border-slate-700'
                                                                }`}
                                                            >
                                                                {(getDaysUntilExpiry(
                                                                    item.expiryDate,
                                                                ) ?? 999) < 0
                                                                    ? 'Expired'
                                                                    : 'Near-Exp'}
                                                            </span>
                                                        )}
                                                    <p
                                                        className={`text-[11px] ${
                                                            isLight
                                                                ? 'text-slate-500'
                                                                : 'text-slate-400'
                                                        }`}
                                                    >
                                                        Batch {item.batchNumber} •{' '}
                                                        <strong>
                                                            {item.qty}
                                                            {item.bonusQty > 0
                                                                ? ` + ${item.bonusQty} free`
                                                                : ''}
                                                        </strong>{' '}
                                                        units
                                                    </p>
                                                </div>
                                                <div className="text-right shrink-0">
                                                    <p className="text-xs font-bold">
                                                        Rs. {Math.round(itemCost).toLocaleString()}
                                                    </p>
                                                    <p
                                                        className={`text-[10px] ${
                                                            isLight
                                                                ? 'text-slate-500'
                                                                : 'text-slate-400'
                                                        }`}
                                                    >
                                                        Exp: {item.expiryDate || '—'}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-700/20 text-[11px]">
                                                <div className="space-y-0.5 opacity-80">
                                                    <p>{item.supplierName || 'Distributor'}</p>
                                                    <p>Returned: {formattedDate}</p>
                                                </div>

                                                {confirmRestoreId === item.id ? (
                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setConfirmRestoreId(null)
                                                            }
                                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                                                isLight
                                                                    ? 'bg-slate-100 border-slate-300 text-slate-700'
                                                                    : 'bg-slate-800 border-slate-700 text-slate-300'
                                                            }`}
                                                        >
                                                            No
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={async () => {
                                                                setConfirmRestoreId(null);
                                                                await db.batches.update(item.id, {
                                                                    status: 'active',
                                                                });
                                                                triggerToast(
                                                                    `Restored to stock: ${item.medicineName}`,
                                                                );
                                                            }}
                                                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 text-white cursor-pointer"
                                                        >
                                                            Yes
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmRestoreId(item.id)}
                                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border shrink-0 transition cursor-pointer ${
                                                            isLight
                                                                ? 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                                                                : 'bg-slate-800/80 hover:bg-slate-800 border-slate-700 text-slate-300'
                                                        }`}
                                                    >
                                                        Restore
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>
            )}
            {/* Tumhare baqi modals (Return History, Scanned Bill, Scan Source Picker, LicenseLockModal, Toast) */}

            <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleBillPhoto}
                className="hidden"
            />

            <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleBillPhoto}
                className="hidden"
            />
        </>
    );
}
