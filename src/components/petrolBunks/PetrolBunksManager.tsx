import React, { useState } from 'react';
import { CircleDollarSign, Fuel, MapPin, Pencil, Plus, Search, Trash2, X, Truck, User } from 'lucide-react';
import { PetrolBunkPayment, PetrolBunkPurchase, PetrolBunkRecord, PetrolBunkVehicleEntry } from '../../types';
import { repository } from '../../services/repository';
import { useAuth } from '../../context/AuthContext';
import { formatINR } from '../../utils/depthCalculator';

interface VehicleFormItem {
  id: string;
  vehicleNumber: string;
  managerName: string;
  litres: string;
  ratePerLitre: string;
  amount: string;
  driverName: string;
  remarks: string;
}

const emptyBunkForm = { name: '', address: '' };

const createEmptyVehicle = (index: number = 0): VehicleFormItem => ({
  id: `veh-${Date.now()}-${index}`,
  vehicleNumber: '',
  managerName: '',
  litres: '',
  ratePerLitre: '',
  amount: '',
  driverName: '',
  remarks: '',
});

const emptyPaymentForm = {
  date: new Date().toISOString().split('T')[0],
  amount: '',
};

const formatDate = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString();

export const getPurchaseAmount = (purchase: PetrolBunkPurchase): number => {
  if (purchase.vehicles && purchase.vehicles.length > 0) {
    return purchase.vehicles.reduce((sum, v) => sum + (Number(v.amount) || 0), 0);
  }
  if (purchase.totalAmount !== undefined && purchase.totalAmount > 0) {
    return purchase.totalAmount;
  }
  return (Number(purchase.quantityLitres) || 0) * (Number(purchase.ratePerLitre) || 0);
};

export const getPurchaseLitres = (purchase: PetrolBunkPurchase): number => {
  if (purchase.vehicles && purchase.vehicles.length > 0) {
    return purchase.vehicles.reduce((sum, v) => sum + (Number(v.litres) || 0), 0);
  }
  return Number(purchase.quantityLitres) || 0;
};

export const PetrolBunksManager: React.FC = () => {
  const { canDelete, currentUser } = useAuth();
  const [bunks, setBunks] = useState<PetrolBunkRecord[]>(() => repository.getPetrolBunks());
  const [searchTerm, setSearchTerm] = useState('');
  const [isBunkModalOpen, setIsBunkModalOpen] = useState(false);
  const [editingBunk, setEditingBunk] = useState<PetrolBunkRecord | null>(null);
  const [bunkForm, setBunkForm] = useState(emptyBunkForm);
  const [selectedBunk, setSelectedBunk] = useState<PetrolBunkRecord | null>(null);

  // Multi-vehicle purchase form state
  const [isPurchaseModalOpen, setIsPurchaseModalOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<PetrolBunkPurchase | null>(null);
  const [purchaseDate, setPurchaseDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [vehicles, setVehicles] = useState<VehicleFormItem[]>([createEmptyVehicle()]);

  // Payment modal state
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<PetrolBunkPayment | null>(null);
  const [paymentForm, setPaymentForm] = useState(emptyPaymentForm);

  const refreshBunks = () => setBunks([...repository.getPetrolBunks()]);

  // Search filter across bunk name, address, vehicle number, and manager name
  const filteredBunks = bunks.filter(bunk => {
    const query = searchTerm.toLowerCase().trim();
    if (!query) return true;

    if (bunk.name.toLowerCase().includes(query) || bunk.address.toLowerCase().includes(query)) {
      return true;
    }

    return bunk.purchases.some(p => {
      if (p.vehicles && p.vehicles.some(v =>
        v.vehicleNumber.toLowerCase().includes(query) ||
        v.managerName.toLowerCase().includes(query) ||
        Boolean(v.driverName && v.driverName.toLowerCase().includes(query)) ||
        Boolean(v.remarks && v.remarks.toLowerCase().includes(query))
      )) {
        return true;
      }
      if (p.vehicleNumber && p.vehicleNumber.toLowerCase().includes(query)) return true;
      if (p.managerName && p.managerName.toLowerCase().includes(query)) return true;
      if (p.driverName && p.driverName.toLowerCase().includes(query)) return true;
      return false;
    });
  });

  const closeBunkModal = () => {
    setIsBunkModalOpen(false);
    setEditingBunk(null);
    setBunkForm(emptyBunkForm);
  };

  const openAddBunkModal = () => {
    setEditingBunk(null);
    setBunkForm(emptyBunkForm);
    setIsBunkModalOpen(true);
  };

  const openEditBunkModal = (bunk: PetrolBunkRecord) => {
    setEditingBunk(bunk);
    setBunkForm({ name: bunk.name, address: bunk.address });
    setIsBunkModalOpen(true);
  };

  const handleSaveBunk = (event: React.FormEvent) => {
    event.preventDefault();
    if (!bunkForm.name.trim() || !bunkForm.address.trim()) {
      alert('Please enter the petrol bunk name and address.');
      return;
    }

    repository.savePetrolBunk({
      id: editingBunk?.id || `petrol-bunk-${Date.now()}`,
      name: bunkForm.name.trim(),
      address: bunkForm.address.trim(),
      purchases: editingBunk?.purchases || [],
      payments: editingBunk?.payments || [],
      createdBy: editingBunk?.createdBy || currentUser.name,
      createdDate: editingBunk?.createdDate || new Date().toISOString().split('T')[0],
    }, currentUser.name);
    closeBunkModal();
    refreshBunks();
  };

  const closePurchaseModal = () => {
    setIsPurchaseModalOpen(false);
    setEditingPurchase(null);
    setPurchaseDate(new Date().toISOString().split('T')[0]);
    setVehicles([createEmptyVehicle()]);
  };

  const openAddPurchaseModal = (bunk: PetrolBunkRecord) => {
    setSelectedBunk(bunk);
    setEditingPurchase(null);
    setPurchaseDate(new Date().toISOString().split('T')[0]);
    setVehicles([createEmptyVehicle(0)]);
    setIsPurchaseModalOpen(true);
  };

  const openEditPurchaseModal = (bunk: PetrolBunkRecord, purchase: PetrolBunkPurchase) => {
    setSelectedBunk(bunk);
    setEditingPurchase(purchase);
    setPurchaseDate(purchase.date);

    if (purchase.vehicles && purchase.vehicles.length > 0) {
      setVehicles(purchase.vehicles.map((v, i) => ({
        id: v.id || `veh-${purchase.id}-${i}`,
        vehicleNumber: v.vehicleNumber || '',
        managerName: v.managerName || '',
        litres: v.litres ? String(v.litres) : '',
        ratePerLitre: v.ratePerLitre ? String(v.ratePerLitre) : '',
        amount: v.amount ? String(v.amount) : '',
        driverName: v.driverName || '',
        remarks: v.remarks || '',
      })));
    } else {
      // Legacy single entry
      const litres = purchase.quantityLitres || 0;
      const rate = purchase.ratePerLitre || 0;
      const amount = purchase.totalAmount || (litres * rate) || 0;
      setVehicles([{
        id: `veh-${purchase.id}-0`,
        vehicleNumber: purchase.vehicleNumber || '',
        managerName: purchase.managerName || '',
        litres: litres ? String(litres) : '',
        ratePerLitre: rate ? String(rate) : '',
        amount: amount ? String(amount) : '',
        driverName: purchase.driverName || '',
        remarks: purchase.remarks || '',
      }]);
    }

    setIsPurchaseModalOpen(true);
  };

  const handleAddVehicle = () => {
    setVehicles(prev => [...prev, createEmptyVehicle(prev.length)]);
  };

  const handleRemoveVehicle = (index: number) => {
    if (vehicles.length <= 1) return;
    setVehicles(prev => prev.filter((_, i) => i !== index));
  };

  const handleVehicleChange = (index: number, field: keyof VehicleFormItem, value: string) => {
    setVehicles(prev => {
      const updated = [...prev];
      const current = { ...updated[index], [field]: value };

      if (field === 'litres' || field === 'ratePerLitre') {
        const litres = Number(field === 'litres' ? value : current.litres);
        const rate = Number(field === 'ratePerLitre' ? value : current.ratePerLitre);
        if (litres > 0 && rate > 0) {
          current.amount = String(Math.round(litres * rate * 100) / 100);
        }
      } else if (field === 'amount') {
        const litres = Number(current.litres);
        const amount = Number(value);
        if (litres > 0 && amount > 0) {
          current.ratePerLitre = String(Math.round((amount / litres) * 100) / 100);
        }
      }

      updated[index] = current;
      return updated;
    });
  };

  const modalTotalLitres = vehicles.reduce((sum, v) => sum + (Number(v.litres) || 0), 0);
  const modalTotalAmount = vehicles.reduce((sum, v) => sum + (Number(v.amount) || 0), 0);

  const handleSavePurchase = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedBunk || !purchaseDate) {
      alert('Please enter the purchase date.');
      return;
    }

    // Validate vehicles
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (!v.vehicleNumber.trim()) {
        alert(`Please enter the Vehicle / Lorry Number for Vehicle ${i + 1}.`);
        return;
      }
      if (!v.managerName.trim()) {
        alert(`Please enter the Manager Name responsible for Vehicle ${i + 1} (${v.vehicleNumber}).`);
        return;
      }
      const litres = Number(v.litres);
      if (!Number.isFinite(litres) || litres <= 0) {
        alert(`Please enter valid diesel litres for Vehicle ${i + 1} (${v.vehicleNumber}).`);
        return;
      }
      const amount = Number(v.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        alert(`Please enter a valid diesel amount for Vehicle ${i + 1} (${v.vehicleNumber}).`);
        return;
      }
    }

    const finalVehicles: PetrolBunkVehicleEntry[] = vehicles.map(v => {
      const litres = Number(v.litres);
      const amount = Number(v.amount);
      const rate = v.ratePerLitre
        ? Number(v.ratePerLitre)
        : (litres > 0 ? Math.round((amount / litres) * 100) / 100 : undefined);

      return {
        id: v.id || `veh-${Date.now()}-${Math.random()}`,
        vehicleNumber: v.vehicleNumber.trim().toUpperCase(),
        managerName: v.managerName.trim(),
        litres,
        ratePerLitre: rate,
        amount,
        driverName: v.driverName.trim() || undefined,
        remarks: v.remarks.trim() || undefined,
      };
    });

    const totalLitres = finalVehicles.reduce((sum, v) => sum + v.litres, 0);
    const totalAmount = finalVehicles.reduce((sum, v) => sum + v.amount, 0);
    const avgRate = totalLitres > 0 ? Math.round((totalAmount / totalLitres) * 100) / 100 : 0;

    const purchase: PetrolBunkPurchase = {
      id: editingPurchase?.id || `purchase-${Date.now()}`,
      date: purchaseDate,
      quantityLitres: totalLitres,
      ratePerLitre: avgRate,
      totalAmount,
      vehicles: finalVehicles,
      // For backwards compatibility:
      vehicleNumber: finalVehicles[0]?.vehicleNumber,
      managerName: finalVehicles[0]?.managerName,
    };

    const purchases = editingPurchase
      ? selectedBunk.purchases.map(item => item.id === editingPurchase.id ? purchase : item)
      : [...selectedBunk.purchases, purchase];

    const updatedBunk = { ...selectedBunk, purchases };
    repository.savePetrolBunk(updatedBunk, currentUser.name);
    setSelectedBunk(updatedBunk);
    closePurchaseModal();
    refreshBunks();
  };

  const closePaymentModal = () => {
    setIsPaymentModalOpen(false);
    setEditingPayment(null);
    setPaymentForm(emptyPaymentForm);
  };

  const openAddPaymentModal = (bunk: PetrolBunkRecord) => {
    setSelectedBunk(bunk);
    setEditingPayment(null);
    setPaymentForm(emptyPaymentForm);
    setIsPaymentModalOpen(true);
  };

  const openEditPaymentModal = (bunk: PetrolBunkRecord, payment: PetrolBunkPayment) => {
    setSelectedBunk(bunk);
    setEditingPayment(payment);
    setPaymentForm({ date: payment.date, amount: String(payment.amount) });
    setIsPaymentModalOpen(true);
  };

  const handleSavePayment = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedBunk || !paymentForm.date || !paymentForm.amount) {
      alert('Please enter the payment date and amount.');
      return;
    }

    const amount = Number(paymentForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      alert('Payment amount must be greater than zero.');
      return;
    }

    const payment: PetrolBunkPayment = {
      id: editingPayment?.id || `petrol-payment-${Date.now()}`,
      date: paymentForm.date,
      amount,
    };
    const payments = editingPayment
      ? selectedBunk.payments.map(item => item.id === editingPayment.id ? payment : item)
      : [...selectedBunk.payments, payment];
    const updatedBunk = { ...selectedBunk, payments };
    repository.savePetrolBunk(updatedBunk, currentUser.name);
    setSelectedBunk(updatedBunk);
    closePaymentModal();
    refreshBunks();
  };

  const handleDeletePurchase = (bunk: PetrolBunkRecord, purchase: PetrolBunkPurchase) => {
    if (!canDelete) {
      alert('Only the Owner can delete petrol purchase records.');
      return;
    }
    if (!window.confirm(`Delete the diesel entry dated ${formatDate(purchase.date)} (${formatINR(getPurchaseAmount(purchase))})?`)) return;
    const updatedBunk = {
      ...bunk,
      purchases: bunk.purchases.filter(item => item.id !== purchase.id),
    };
    repository.savePetrolBunk(updatedBunk, currentUser.name);
    setSelectedBunk(updatedBunk);
    refreshBunks();
  };

  const handleDeletePayment = (bunk: PetrolBunkRecord, payment: PetrolBunkPayment) => {
    if (!canDelete) {
      alert('Only the Owner can delete petrol payment records.');
      return;
    }
    if (!window.confirm(`Delete the payment dated ${formatDate(payment.date)}?`)) return;
    const updatedBunk = {
      ...bunk,
      payments: bunk.payments.filter(item => item.id !== payment.id),
    };
    repository.savePetrolBunk(updatedBunk, currentUser.name);
    setSelectedBunk(updatedBunk);
    refreshBunks();
  };

  const handleDeleteBunk = (bunk: PetrolBunkRecord) => {
    if (!canDelete) {
      alert('Only the Owner can delete petrol bunk records.');
      return;
    }
    if (!window.confirm(`Delete petrol bunk "${bunk.name}" and its purchase history?`)) return;
    repository.deletePetrolBunk(bunk.id, currentUser.name);
    if (selectedBunk?.id === bunk.id) setSelectedBunk(null);
    refreshBunks();
  };

  const sortedPurchases = (bunk: PetrolBunkRecord) =>
    [...bunk.purchases].sort((a, b) => a.date.localeCompare(b.date));

  const dateRange = (bunk: PetrolBunkRecord) => {
    const purchases = sortedPurchases(bunk);
    if (!purchases.length) return 'No entries';
    const first = purchases[0].date;
    const last = purchases[purchases.length - 1].date;
    return first === last ? formatDate(first) : `${formatDate(first)} – ${formatDate(last)}`;
  };

  const totalQuantity = (bunk: PetrolBunkRecord) =>
    bunk.purchases.reduce((total, purchase) => total + getPurchaseLitres(purchase), 0);

  const totalPurchaseCost = (bunk: PetrolBunkRecord) =>
    bunk.purchases.reduce((total, purchase) => total + getPurchaseAmount(purchase), 0);

  const totalPaid = (bunk: PetrolBunkRecord) =>
    bunk.payments.reduce((total, payment) => total + payment.amount, 0);

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="bg-[#191f2d] rounded-2xl p-4 md:p-5 border border-slate-800 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Petrol Bunk Details</h1>
          <p className="text-xs text-slate-300">Track petrol &amp; diesel quantities, multi-vehicle lorry entries, and responsible managers.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          <div className="relative flex-1 md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={searchTerm}
              onChange={event => setSearchTerm(event.target.value)}
              placeholder="Search bunk, address, vehicle #, manager..."
              className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>
          <button
            onClick={openAddBunkModal}
            className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-900 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Petrol Bunk
          </button>
        </div>
      </div>

      {/* Main Bunks Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {filteredBunks.length === 0 ? (
          <div className="p-10 text-center">
            <Fuel className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-600">
              {bunks.length ? 'No petrol bunks match your search.' : 'No petrol bunk details added yet.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                  <th className="p-3.5">Petrol Bunk</th>
                  <th className="p-3.5">Address</th>
                  <th className="p-3.5">Dates</th>
                  <th className="p-3.5 text-right">Diesel / Petrol Quantity</th>
                  <th className="p-3.5 text-right">Amount to Pay</th>
                  <th className="p-3.5 text-right">Amount Paid</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBunks.map(bunk => {
                  const uniqueVehicles = Array.from(new Set(
                    bunk.purchases.flatMap(p =>
                      p.vehicles?.map(v => v.vehicleNumber) || (p.vehicleNumber ? [p.vehicleNumber] : [])
                    )
                  )).filter(Boolean);

                  return (
                    <tr key={bunk.id} className="hover:bg-slate-50/70">
                      <td className="p-3.5 font-bold text-slate-900">
                        <div>
                          <span className="inline-flex items-center gap-2">
                            <Fuel className="w-4 h-4 text-amber-600" />
                            {bunk.name}
                          </span>
                          {uniqueVehicles.length > 0 && (
                            <div className="text-[10px] font-normal text-slate-500 mt-1 flex items-center gap-1 flex-wrap">
                              <Truck className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{uniqueVehicles.slice(0, 3).join(', ')}{uniqueVehicles.length > 3 ? ` +${uniqueVehicles.length - 3} more` : ''}</span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="p-3.5 text-slate-700">
                        <span className="inline-flex items-start gap-1.5">
                          <MapPin className="w-3.5 h-3.5 mt-0.5 text-slate-400 shrink-0" />
                          {bunk.address}
                        </span>
                      </td>
                      <td className="p-3.5 whitespace-nowrap text-slate-700">{dateRange(bunk)}</td>
                      <td className="p-3.5 text-right font-mono text-slate-700">{totalQuantity(bunk).toLocaleString()} L</td>
                      <td className="p-3.5 text-right font-mono font-bold text-amber-700">{formatINR(totalPurchaseCost(bunk))}</td>
                      <td className="p-3.5 text-right font-mono font-bold text-emerald-700">{formatINR(totalPaid(bunk))}</td>
                      <td className="p-3.5 text-right whitespace-nowrap">
                        <button
                          onClick={() => setSelectedBunk(bunk)}
                          className="px-2 py-1 text-slate-600 hover:text-amber-700 font-semibold cursor-pointer"
                          title="View purchase history"
                        >
                          History
                        </button>
                        <button
                          onClick={() => openAddPurchaseModal(bunk)}
                          className="p-1.5 text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer"
                          title="Add diesel entry"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openAddPaymentModal(bunk)}
                          className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                          title="Record a separate payment"
                        >
                          <CircleDollarSign className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openEditBunkModal(bunk)}
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                          title="Edit petrol bunk"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {canDelete && (
                          <button
                            onClick={() => handleDeleteBunk(bunk)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                            title="Delete petrol bunk"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                  <td colSpan={3} className="p-3.5">Total active bunks: {filteredBunks.length}</td>
                  <td className="p-3.5 text-right font-mono">
                    Total: {filteredBunks.reduce((sum, bunk) => sum + totalQuantity(bunk), 0).toLocaleString()} L
                  </td>
                  <td className="p-3.5 text-right font-mono text-amber-700">
                    To pay: {formatINR(filteredBunks.reduce((sum, bunk) => sum + totalPurchaseCost(bunk), 0))}
                  </td>
                  <td className="p-3.5 text-right font-mono text-emerald-700">
                    Paid: {formatINR(filteredBunks.reduce((sum, bunk) => sum + totalPaid(bunk), 0))}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Petrol Bunk Modal */}
      {isBunkModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Fuel className="w-5 h-5 text-amber-600" />
                {editingBunk ? 'Edit Petrol Bunk' : 'Add Petrol Bunk'}
              </h2>
              <button onClick={closeBunkModal} className="p-1 text-slate-400 hover:text-slate-800" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveBunk} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Petrol Bunk Name *</label>
                <input
                  required
                  autoFocus
                  value={bunkForm.name}
                  onChange={event => setBunkForm({ ...bunkForm, name: event.target.value })}
                  placeholder="e.g. Indian Oil - Chitradurga"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 text-slate-900"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Address / Location *</label>
                <input
                  required
                  value={bunkForm.address}
                  onChange={event => setBunkForm({ ...bunkForm, address: event.target.value })}
                  placeholder="Street, area, town"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 text-slate-900"
                />
              </div>
              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
                <button type="button" onClick={closeBunkModal} className="px-4 py-2 text-slate-600 hover:text-slate-900 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2.5 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-xl shadow cursor-pointer">
                  {editingBunk ? 'Save Changes' : 'Save Petrol Bunk'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* History Modal */}
      {selectedBunk && !isPurchaseModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">{selectedBunk.name} — History</h2>
                <p className="text-xs text-slate-500 mt-1">{selectedBunk.address}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => openAddPurchaseModal(selectedBunk)}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Diesel Entry
                </button>
                <button
                  onClick={() => openAddPaymentModal(selectedBunk)}
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <CircleDollarSign className="w-3.5 h-3.5" /> Add Payment
                </button>
                <button onClick={() => setSelectedBunk(null)} className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer" aria-label="Close history">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="max-h-[65vh] overflow-y-auto space-y-6">
              {/* Diesel Entries Section */}
              <section>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    Diesel / Fuel Entries ({selectedBunk.purchases.length})
                  </h3>
                  {selectedBunk.purchases.length > 0 && (
                    <span className="text-xs font-semibold text-slate-600">
                      Total: <strong className="text-slate-900">{totalQuantity(selectedBunk).toLocaleString()} L</strong> • <strong className="text-amber-800">{formatINR(totalPurchaseCost(selectedBunk))}</strong>
                    </span>
                  )}
                </div>

                {selectedBunk.purchases.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                    No diesel entries recorded yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {sortedPurchases(selectedBunk).map(purchase => {
                      const purchaseLitres = getPurchaseLitres(purchase);
                      const purchaseAmt = getPurchaseAmount(purchase);
                      const pVehicles = purchase.vehicles || [];

                      return (
                        <div key={purchase.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-slate-900 text-xs">📅 {formatDate(purchase.date)}</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                {pVehicles.length > 1 ? `${pVehicles.length} Vehicles (Lorries)` : (pVehicles[0]?.vehicleNumber ? '1 Vehicle' : 'Single Fuel Entry')}
                              </span>
                            </div>
                            <div className="flex items-center gap-4">
                              <div className="text-right">
                                <span className="font-mono text-xs text-slate-600 mr-2">{purchaseLitres.toLocaleString()} L</span>
                                <span className="font-mono font-black text-amber-700 text-sm">{formatINR(purchaseAmt)}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => openEditPurchaseModal(selectedBunk, purchase)}
                                  className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                                  title="Edit diesel entry"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {canDelete && (
                                  <button
                                    onClick={() => handleDeletePurchase(selectedBunk, purchase)}
                                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                    title="Delete diesel entry"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Individual Vehicle Cards */}
                          {pVehicles.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                              {pVehicles.map((v, vIdx) => (
                                <div key={v.id || vIdx} className="p-2.5 bg-white border border-slate-200 rounded-lg space-y-1">
                                  <div className="flex items-center justify-between">
                                    <span className="font-mono font-bold text-slate-900 flex items-center gap-1.5">
                                      <Truck className="w-3.5 h-3.5 text-amber-600" />
                                      {v.vehicleNumber}
                                    </span>
                                    <span className="font-mono font-bold text-amber-800">{formatINR(v.amount)}</span>
                                  </div>
                                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                                    <span className="flex items-center gap-1">
                                      <User className="w-3 h-3 text-slate-400" />
                                      <strong>Manager:</strong> {v.managerName}
                                    </span>
                                    <span className="font-mono">{v.litres.toLocaleString()} L</span>
                                  </div>
                                  {(v.driverName || v.remarks) && (
                                    <div className="text-[10px] text-slate-500 pt-1 border-t border-slate-100 flex items-center justify-between flex-wrap gap-1">
                                      {v.driverName && <span>Driver: {v.driverName}</span>}
                                      {v.remarks && <span>Note: {v.remarks}</span>}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="text-xs text-slate-600 flex items-center justify-between">
                              <span>Legacy fuel entry</span>
                              <span className="font-mono">{purchase.quantityLitres} L @ {formatINR(purchase.ratePerLitre)}/L</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Payments Section */}
              <section>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    Separate Bunk Payments ({selectedBunk.payments.length})
                  </h3>
                  {selectedBunk.payments.length > 0 && (
                    <span className="text-xs font-semibold text-emerald-700">
                      Total Paid: <strong>{formatINR(totalPaid(selectedBunk))}</strong>
                    </span>
                  )}
                </div>

                {selectedBunk.payments.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                    No payments recorded yet.
                  </p>
                ) : (
                  <table className="w-full text-left text-xs bg-slate-50 border border-slate-200 rounded-xl overflow-hidden">
                    <thead>
                      <tr className="text-slate-600 border-b border-slate-200 bg-slate-100 font-bold text-[11px]">
                        <th className="p-2.5">Payment Date</th>
                        <th className="p-2.5 text-right">Amount Paid</th>
                        <th className="p-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {[...selectedBunk.payments].sort((a, b) => a.date.localeCompare(b.date)).map(payment => (
                        <tr key={payment.id} className="bg-white hover:bg-slate-50">
                          <td className="p-2.5">{formatDate(payment.date)}</td>
                          <td className="p-2.5 text-right font-mono font-bold text-emerald-700">{formatINR(payment.amount)}</td>
                          <td className="p-2.5 text-right whitespace-nowrap">
                            <button
                              onClick={() => openEditPaymentModal(selectedBunk, payment)}
                              className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded"
                              title="Edit payment"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {canDelete && (
                              <button
                                onClick={() => handleDeletePayment(selectedBunk, payment)}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                                title="Delete payment"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Diesel Entry Modal (Multi-Vehicle Support) */}
      {isPurchaseModalOpen && selectedBunk && (
        <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 animate-in fade-in overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl p-6 my-auto max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4 shrink-0">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Fuel className="w-5 h-5 text-amber-600" />
                  {editingPurchase ? 'Edit Diesel Entry' : 'Add Diesel Entry'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">Petrol Bunk: <strong>{selectedBunk.name}</strong> ({selectedBunk.address})</p>
              </div>
              <button onClick={closePurchaseModal} className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePurchase} className="space-y-4 text-xs overflow-y-auto flex-1 pr-1">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={purchaseDate}
                  onChange={event => setPurchaseDate(event.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 text-slate-900 font-medium"
                />
              </div>

              {/* Vehicles Header & Add Button */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <div>
                  <h3 className="font-bold text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-amber-600" />
                    Vehicles / Lorries Filled ({vehicles.length})
                  </h3>
                  <p className="text-[11px] text-slate-500">Record each lorry, its responsible manager, and diesel amount separately.</p>
                </div>
                <button
                  type="button"
                  onClick={handleAddVehicle}
                  className="px-3 py-1.5 bg-[#191f2d] hover:bg-slate-800 text-white rounded-lg font-bold flex items-center gap-1 shadow-sm transition-all cursor-pointer text-xs"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Another Vehicle
                </button>
              </div>

              {/* Vehicles List */}
              <div className="space-y-3">
                {vehicles.map((v, index) => (
                  <div key={v.id || index} className="p-3.5 bg-slate-50 border border-slate-300 rounded-xl space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                      <span className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                        <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center text-[11px] font-black">
                          {index + 1}
                        </span>
                        Vehicle / Lorry {index + 1}
                      </span>
                      {vehicles.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveVehicle(index)}
                          className="text-red-500 hover:text-red-700 flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                          title="Remove this vehicle"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Remove Vehicle
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Vehicle / Lorry Number *
                        </label>
                        <input
                          type="text"
                          required
                          value={v.vehicleNumber}
                          onChange={e => handleVehicleChange(index, 'vehicleNumber', e.target.value)}
                          placeholder="e.g. KA16 AB 1234"
                          className="w-full bg-white border border-slate-300 rounded-lg p-2 font-mono uppercase text-slate-900 font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Manager Name (Responsible Person) *
                        </label>
                        <input
                          type="text"
                          required
                          value={v.managerName}
                          onChange={e => handleVehicleChange(index, 'managerName', e.target.value)}
                          placeholder="e.g. Ramesh"
                          className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 font-semibold"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Diesel Litres *
                        </label>
                        <input
                          type="number"
                          required
                          min="0.01"
                          step="0.01"
                          value={v.litres}
                          onChange={e => handleVehicleChange(index, 'litres', e.target.value)}
                          placeholder="e.g. 120"
                          className="w-full bg-white border border-slate-300 rounded-lg p-2 font-mono text-slate-900 font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Rate / Litre (₹)
                        </label>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={v.ratePerLitre}
                          onChange={e => handleVehicleChange(index, 'ratePerLitre', e.target.value)}
                          placeholder="e.g. 100"
                          className="w-full bg-white border border-slate-300 rounded-lg p-2 font-mono text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Diesel Amount (₹) *
                        </label>
                        <input
                          type="number"
                          required
                          min="0.01"
                          step="0.01"
                          value={v.amount}
                          onChange={e => handleVehicleChange(index, 'amount', e.target.value)}
                          placeholder="e.g. 12000"
                          className="w-full bg-white border-2 border-amber-300 rounded-lg p-2 font-mono text-amber-900 font-black"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          Driver Name (Optional)
                        </label>
                        <input
                          type="text"
                          value={v.driverName}
                          onChange={e => handleVehicleChange(index, 'driverName', e.target.value)}
                          placeholder="e.g. Basavaraj"
                          className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          Remarks / Rig (Optional)
                        </label>
                        <input
                          type="text"
                          value={v.remarks}
                          onChange={e => handleVehicleChange(index, 'remarks', e.target.value)}
                          placeholder="e.g. Rig-104 Compressor"
                          className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-800"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Bottom Add Vehicle Button */}
              <button
                type="button"
                onClick={handleAddVehicle}
                className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl border border-dashed border-slate-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add Another Vehicle (Lorry)
              </button>

              {/* Overall Total Summary Box */}
              <div className="rounded-xl border-2 border-amber-300 bg-amber-50 px-4 py-3 grid grid-cols-3 gap-2 text-center">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-600 block">Total Vehicles</span>
                  <span className="text-sm font-black font-mono text-slate-900">{vehicles.length} Lorries</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-600 block">Total Diesel</span>
                  <span className="text-sm font-black font-mono text-slate-900">{modalTotalLitres.toLocaleString()} L</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-amber-900 block">Total Petrol Bunk Expense</span>
                  <span className="text-base font-black font-mono text-amber-900">{formatINR(modalTotalAmount)}</span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={closePurchaseModal}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-xl shadow cursor-pointer flex items-center gap-1.5"
                >
                  {editingPurchase ? 'Save Changes' : 'Save Petrol Bunk Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {isPaymentModalOpen && selectedBunk && (
        <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <h2 className="text-base font-bold text-slate-900">
                {editingPayment ? 'Edit Payment' : 'Record Payment'} — {selectedBunk.name}
              </h2>
              <button onClick={closePaymentModal} className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSavePayment} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Payment Date *</label>
                <input
                  type="date"
                  required
                  value={paymentForm.date}
                  onChange={event => setPaymentForm({ ...paymentForm, date: event.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 text-slate-900"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Amount Paid (₹) *</label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={paymentForm.amount}
                  onChange={event => setPaymentForm({ ...paymentForm, amount: event.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 text-slate-900 font-mono font-bold"
                />
              </div>
              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
                <button type="button" onClick={closePaymentModal} className="px-4 py-2 text-slate-600 hover:text-slate-900 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-600 text-white font-bold rounded-xl shadow cursor-pointer">
                  {editingPayment ? 'Save Changes' : 'Save Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
