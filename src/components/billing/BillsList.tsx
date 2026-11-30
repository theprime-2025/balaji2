// Sri Balaji Borewells - Bills Management List (Customer Bills and Owner Bills)
import React, { useState, useMemo } from 'react';
import { FileText, Printer, Search, Plus, Trash2, Pencil, Check, X, Users, Disc, CircleDollarSign, History, Image } from 'lucide-react';
import { Bill, BillType, Borewell, Customer, Payment, PaymentMethod } from '../../types';
import { repository } from '../../services/repository';
import { formatINR } from '../../utils/depthCalculator';
import { useAuth } from '../../context/AuthContext';
import { CustomerList } from '../customers/CustomerList';
import { BorewellList } from '../borewells/BorewellList';

interface BillsListProps {
  onOpenPrint: (bill: Bill, autoAction?: 'print' | 'pdf' | 'jpeg') => void;
  onOpenGenerator: (type?: BillType) => void;
  onSelectBill: (bill: Bill) => void;
  onSelectBorewell: (borewell: Borewell) => void;
  onCreateBorewellForCustomer: (customer: Customer) => void;
  onGenerateBillForBorewell: (borewell: Borewell) => void;
  onGenerateBorewellBill: (borewell: Borewell, type: 'CUSTOMER' | 'OWNER') => void;
  onAddPayment: (borewell: Borewell) => void;
  onEditBill?: (bill: Bill) => void;
}

export const BillsList: React.FC<BillsListProps> = ({
  onOpenPrint,
  onOpenGenerator,
  onSelectBill,
  onSelectBorewell,
  onCreateBorewellForCustomer,
  onGenerateBillForBorewell,
  onGenerateBorewellBill,
  onAddPayment,
  onEditBill,
}) => {
  const { canDelete, canRecordPayments, currentUser } = useAuth();
  const [activeSection, setActiveSection] = useState<'BILLS' | 'CUSTOMERS' | 'BOREWELLS'>('BILLS');
  const [bills, setBills] = useState<Bill[]>(() => repository.getBills());
  const [customers, setCustomers] = useState<Customer[]>(() => repository.getCustomers());
  const [borewells, setBorewells] = useState<Borewell[]>(() => repository.getBorewells());
  const [searchTerm, setSearchTerm] = useState('');
  const [billTypeFilter, setBillTypeFilter] = useState<'ALL' | 'CUSTOMER' | 'OWNER' | 'REBORE' | 'OWNER_REBORE'>('CUSTOMER');
  const [previousTab, setPreviousTab] = useState<'ALL' | 'CUSTOMER' | 'OWNER' | 'REBORE' | 'OWNER_REBORE'>('CUSTOMER');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Paid' | 'Partial' | 'Unpaid'>('ALL');
  const [historyBill, setHistoryBill] = useState<Bill | null>(null);
  const [paymentBill, setPaymentBill] = useState<Bill | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentRemarks, setPaymentRemarks] = useState('');
  const [editingManagerBillId, setEditingManagerBillId] = useState<string | null>(null);
  const [managerDraft, setManagerDraft] = useState<string>('');

  const refreshBills = () => {
    setBills([...repository.getBills()]);
    setCustomers([...repository.getCustomers()]);
    setBorewells([...repository.getBorewells()]);
  };

  const customerMap = useMemo(() => {
    const map = new Map<string, Customer>();
    customers.forEach(c => map.set(c.id, c));
    return map;
  }, [customers]);

  const borewellMap = useMemo(() => {
    const map = new Map<string, Borewell>();
    borewells.forEach(bw => map.set(bw.id, bw));
    return map;
  }, [borewells]);

  const openPaymentModal = (bill: Bill) => {
    setPaymentBill(bill);
    setPaymentAmount('');
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setPaymentMethod('Cash');
    setPaymentReference('');
    setPaymentRemarks('');
  };

  const closePaymentModal = () => {
    setPaymentBill(null);
  };

  const handleRecordPayment = (event: React.FormEvent) => {
    event.preventDefault();
    if (!paymentBill) return;

    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      alert('Please enter a valid payment amount.');
      return;
    }
    if (amount > paymentBill.pendingBalance) {
      alert(`Payment amount cannot exceed the pending balance of ${formatINR(paymentBill.pendingBalance)}.`);
      return;
    }

    const payment: Payment = {
      id: `pay-${Date.now()}`,
      receiptNumber: '',
      borewellId: paymentBill.borewellId,
      borewellCode: paymentBill.borewellCode,
      billId: paymentBill.id,
      billNumber: paymentBill.billNumber,
      customerId: paymentBill.customerId,
      customerName: paymentBill.customerName,
      paymentDate,
      amount,
      paymentMethod,
      referenceNumber: paymentReference.trim(),
      remarks: paymentRemarks.trim(),
      recordedBy: currentUser.name,
      createdDate: new Date().toISOString().split('T')[0],
    };

    repository.savePayment(payment, currentUser.name);
    refreshBills();
    closePaymentModal();
  };

  const handleSaveManagerEdit = (bill: Bill) => {
    const trimmed = managerDraft.trim();
    if (!trimmed) {
      alert('Manager name cannot be empty.');
      return;
    }

    const updated = [...bills];
    const index = updated.findIndex(item => item.id === bill.id);
    if (index >= 0) {
      updated[index] = { ...updated[index], managerName: trimmed };
      repository.saveBill(updated[index], currentUser.name);
      refreshBills();
      setEditingManagerBillId(null);
      setManagerDraft('');
    }
  };

  const filteredBills = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    const seenIds = new Set<string>();

    return bills.filter(b => {
      // Prevent duplicate bills in search results
      if (seenIds.has(b.id)) return false;

      const customer = customerMap.get(b.customerId);
      const borewell = borewellMap.get(b.borewellId);

      const matchesSearch = !q || (
        // 1. Customer Name
        Boolean(b.customerName && b.customerName.toLowerCase().includes(q)) ||
        Boolean(customer?.name && customer.name.toLowerCase().includes(q)) ||

        // 2. Village Name (in customer address field, village field, full address, city/taluk, or borewell location field)
        Boolean(b.customerAddress && b.customerAddress.toLowerCase().includes(q)) ||
        Boolean(b.drillingLocation && b.drillingLocation.toLowerCase().includes(q)) ||
        Boolean(customer?.village && customer.village.toLowerCase().includes(q)) ||
        Boolean(customer?.fullAddress && customer.fullAddress.toLowerCase().includes(q)) ||
        Boolean(customer?.city && customer.city.toLowerCase().includes(q)) ||
        Boolean(customer?.taluk && customer.taluk.toLowerCase().includes(q)) ||
        Boolean(customer?.district && customer.district.toLowerCase().includes(q)) ||
        Boolean(borewell?.location && borewell.location.toLowerCase().includes(q)) ||

        // 3. Phone Number
        Boolean(b.customerPhone && b.customerPhone.toLowerCase().includes(q)) ||
        Boolean(customer?.phone && customer.phone.toLowerCase().includes(q)) ||
        Boolean(customer?.altPhone && customer.altPhone.toLowerCase().includes(q)) ||

        // 4. Bill Number & Borewell Code & Total Depth
        Boolean(b.billNumber && b.billNumber.toLowerCase().includes(q)) ||
        Boolean(b.borewellCode && b.borewellCode.toLowerCase().includes(q)) ||
        Boolean(borewell?.borewellCode && borewell.borewellCode.toLowerCase().includes(q)) ||
        b.totalDepth?.toString() === q
      );

      const matchesType = billTypeFilter === 'ALL' || b.billType === billTypeFilter;
      const matchesStatus = statusFilter === 'ALL' || b.status === statusFilter;

      if (matchesSearch && matchesType && matchesStatus) {
        seenIds.add(b.id);
        return true;
      }
      return false;
    });
  }, [bills, searchTerm, billTypeFilter, statusFilter, customerMap, borewellMap]);

  const handleDelete = (bill: Bill) => {
    if (!canDelete) {
      alert('Only the Owner is authorized to delete bills.');
      return;
    }
    const confirmed = window.confirm(`Are you sure you want to delete ${bill.billNumber}?`);
    if (!confirmed) return;

    repository.deleteBill(bill.id, currentUser.name);
    refreshBills();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        {([
          { id: 'BILLS', label: 'Bills & Slabs', icon: FileText },
          { id: 'CUSTOMERS', label: 'Customers', icon: Users },
          { id: 'BOREWELLS', label: 'Borewells', icon: Disc },
        ] as const).map(section => {
          const Icon = section.icon;
          const isActive = activeSection === section.id;
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => setActiveSection(section.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors ${
                isActive
                  ? 'bg-[#191f2d] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              <Icon className="h-4 w-4" />
              {section.label}
            </button>
          );
        })}
      </div>

      {activeSection === 'CUSTOMERS' && (
        <CustomerList
          onSelectBorewell={onSelectBorewell}
          onSelectBill={onSelectBill}
          onCreateBorewellForCustomer={onCreateBorewellForCustomer}
          onGenerateBillForBorewell={onGenerateBillForBorewell}
        />
      )}

      {activeSection === 'BOREWELLS' && (
        <BorewellList
          onSelectBill={onSelectBill}
          onGenerateBill={onGenerateBorewellBill}
          onOpenPrint={onOpenPrint}
          onAddPayment={onAddPayment}
        />
      )}

      {activeSection === 'BILLS' && <>
      <div role="tablist" aria-label="Bill sections" className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        {([
          { id: 'CUSTOMER', label: 'Customer Bills' },
          { id: 'REBORE', label: 'Re-Bore Customer Bills' },
          { id: 'OWNER_REBORE', label: 'Re-Bore Owner Bills' },
          { id: 'OWNER', label: 'Owner Bills' },
          { id: 'ALL', label: 'All Bills' },
        ] as const).map(section => {
          const isActive = billTypeFilter === section.id;
          return (
            <button
              key={section.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setBillTypeFilter(section.id);
                if (section.id !== 'ALL') {
                  setPreviousTab(section.id);
                }
              }}
              className={`rounded-xl px-4 py-2.5 text-xs font-bold transition-colors ${
                isActive
                  ? 'bg-[#191f2d] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              {section.label}
            </button>
          );
        })}
      </div>

      {/* Top Controls Card */}
      <div className="bg-white rounded-2xl p-4 md:p-5 border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {searchTerm.trim()
              ? `Bills for "${searchTerm.trim()}"`
              : (billTypeFilter === 'CUSTOMER'
                ? 'Customer Bills'
                : billTypeFilter === 'REBORE'
                  ? 'Re-Bore Customer Bills'
                  : billTypeFilter === 'OWNER_REBORE'
                    ? 'Re-Bore Owner Bills'
                    : billTypeFilter === 'OWNER'
                      ? 'Owner Bills'
                      : 'All Bills')}
          </h1>
          <p className="text-xs text-slate-500">
            {searchTerm.trim()
              ? 'Showing all matching bills by customer name, village, phone, or bill number'
              : (billTypeFilter === 'OWNER'
                ? 'Internal owner drilling statements'
                : billTypeFilter === 'OWNER_REBORE'
                  ? 'Internal owner re-borewell drilling and material expenses'
                  : billTypeFilter === 'REBORE'
                    ? 'Flushing, deepening and re-drilling bills for customers'
                    : billTypeFilter === 'CUSTOMER'
                      ? 'Customer invoices and payment statements'
                      : 'Customer invoices, re-borewell bills and owner drilling statements')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          {/* Search */}
          <div className="relative flex-1 md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                const val = e.target.value;
                setSearchTerm(val);
                if (val.trim()) {
                  if (billTypeFilter !== 'ALL') {
                    setPreviousTab(billTypeFilter);
                    setBillTypeFilter('ALL');
                  }
                } else {
                  setBillTypeFilter(previousTab);
                }
              }}
              placeholder="Search bill #, customer, village, phone..."
              className="w-full pl-9 pr-7 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setBillTypeFilter(previousTab);
                }}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All Status</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Partial">Partial</option>
            <option value="Paid">Fully Paid</option>
          </select>

          {/* Generate Button */}
          <button
            onClick={() => onOpenGenerator(billTypeFilter === 'ALL' ? 'CUSTOMER' : billTypeFilter)}
            className="px-4 py-2 bg-[#191f2d] hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" /> New Bill
          </button>
        </div>
      </div>

      {/* Bills Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                <th className="p-3.5">Bill Number</th>
                <th className="p-3.5">Customer &amp; Borewell</th>
                <th className="p-3.5">Date</th>
                <th className="p-3.5">Manager</th>
                <th className="p-3.5 text-right">Depth</th>
                <th className="p-3.5 text-right">Grand Total</th>
                <th className="p-3.5 text-right">Paid</th>
                <th className="p-3.5 text-right">Pending Balance</th>
                <th className="p-3.5 text-center">Status</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBills.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-400">
                    No bills found matching your criteria.
                  </td>
                </tr>
              ) : (
                filteredBills.map(bill => {
                  const isEditingManager = editingManagerBillId === bill.id;
                  return (
                    <tr key={bill.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="p-3.5 font-mono font-bold text-slate-900 text-sm">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{bill.billNumber}</span>
                          {bill.billType === 'REBORE' && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                              RE-BORE
                            </span>
                          )}
                          {bill.billType === 'OWNER_REBORE' && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                              RE-BORE OWNER
                            </span>
                          )}
                          {bill.billType === 'OWNER' && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                              OWNER
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3.5">
                        <div className="font-bold text-slate-900">{bill.customerName}</div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-xs text-cyan-800 font-semibold">{bill.borewellCode}</span>
                          {(customerMap.get(bill.customerId)?.village || bill.drillingLocation || bill.customerAddress) && (
                            <span className="text-[11px] text-slate-500 font-normal">
                              • {customerMap.get(bill.customerId)?.village || bill.drillingLocation || bill.customerAddress}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3.5 text-slate-600 whitespace-nowrap">
                        {bill.billDate}
                      </td>
                      <td className="p-3.5 text-slate-700 whitespace-nowrap">
                        {isEditingManager ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={managerDraft}
                              onChange={(e) => setManagerDraft(e.target.value)}
                              className="w-28 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                            <button
                              onClick={() => handleSaveManagerEdit(bill)}
                              className="p-1 text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                              title="Save manager"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                setEditingManagerBillId(null);
                                setManagerDraft('');
                              }}
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded-lg transition-colors"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span>{bill.managerName || bill.createdBy || '—'}</span>
                            <button
                              onClick={() => {
                                setEditingManagerBillId(bill.id);
                                setManagerDraft(bill.managerName || bill.createdBy || '');
                              }}
                              className="p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 rounded-lg transition-colors"
                              title="Edit manager"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 text-right font-mono font-semibold text-slate-800">
                        {bill.totalDepth} ft
                      </td>
                      <td className="p-3.5 text-right font-mono font-black text-slate-900 text-sm">
                        {formatINR(bill.grandTotal)}
                      </td>
                      <td className="p-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <span className="font-mono font-bold text-emerald-600">
                            {formatINR(bill.amountReceived)}
                          </span>
                          {canRecordPayments && bill.billType !== 'OWNER' && bill.billType !== 'OWNER_REBORE' && (
                            <button
                              onClick={() => openPaymentModal(bill)}
                              className="p-1 text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                              title="Record payment"
                            >
                              <CircleDollarSign className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => setHistoryBill(bill)}
                            className="p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 rounded-lg transition-colors"
                            title="View payment history"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                      <td className="p-3.5 text-right font-mono font-bold text-amber-600">
                        {formatINR(bill.pendingBalance)}
                      </td>
                      <td className="p-3.5 text-center">
                        <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                          bill.status === 'Paid'
                            ? 'bg-emerald-100 text-emerald-800'
                            : (bill.status === 'Partial' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800')
                        }`}>
                          {bill.status}
                        </span>
                      </td>
                      <td className="p-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {onEditBill && (
                            <button
                              onClick={() => onEditBill(bill)}
                              className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                              title="Edit Bill & Payment Allocation"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {/* Bill Actions: Print Bill, Download PDF, Download JPEG */}
                          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                            <button
                              onClick={() => onOpenPrint(bill, 'print')}
                              className="px-2 py-1 bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-600 rounded font-bold flex items-center gap-1 text-[11px] shadow-xs transition-colors cursor-pointer"
                              title="Print Bill (4×6 / A4)"
                            >
                              <Printer className="w-3.5 h-3.5 text-blue-600" />
                              <span className="hidden sm:inline">Print</span>
                            </button>
                            <button
                              onClick={() => onOpenPrint(bill, 'pdf')}
                              className="p-1 bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-600 rounded font-bold flex items-center text-[11px] shadow-xs transition-colors cursor-pointer"
                              title="Download PDF"
                            >
                              <FileText className="w-3.5 h-3.5 text-emerald-600" />
                            </button>
                            <button
                              onClick={() => onOpenPrint(bill, 'jpeg')}
                              className="p-1 bg-white hover:bg-amber-50 text-slate-700 hover:text-amber-600 rounded font-bold flex items-center text-[11px] shadow-xs transition-colors cursor-pointer"
                              title="Download JPEG (for WhatsApp / Mobile)"
                            >
                              <Image className="w-3.5 h-3.5 text-amber-600" />
                            </button>
                          </div>
                          <button
                            onClick={() => setHistoryBill(bill)}
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            title="Bill and payment history"
                          >
                            <History className="w-4 h-4" />
                          </button>
                          {canDelete && (
                            <button
                              onClick={() => handleDelete(bill)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title="Delete Bill"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>}

      {historyBill && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <History className="w-5 h-5 text-blue-600" />
                  History — {historyBill.billNumber}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {historyBill.customerName} • {historyBill.drillingLocation}
                </p>
              </div>
              <button onClick={() => setHistoryBill(null)} className="p-1 text-slate-400 hover:text-slate-800" aria-label="Close history">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-[65vh] overflow-y-auto space-y-6">
              <section>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-700">Payment History</h3>
                {repository.getPayments()
                  .filter(payment => payment.billId === historyBill.id)
                  .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate)).length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500">No payments recorded for this bill.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="text-slate-600 border-b border-slate-200">
                        <th className="py-2">Date</th>
                        <th className="py-2">Receipt</th>
                        <th className="py-2">Method</th>
                        <th className="py-2 text-right">Amount Paid</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {repository.getPayments()
                        .filter(payment => payment.billId === historyBill.id)
                        .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
                        .map(payment => (
                          <tr key={payment.id}>
                            <td className="py-2.5">{payment.paymentDate}</td>
                            <td className="py-2.5 font-mono">{payment.receiptNumber}</td>
                            <td className="py-2.5">{payment.paymentMethod}</td>
                            <td className="py-2.5 text-right font-mono font-bold text-emerald-700">
                              {formatINR(payment.amount)}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                )}
              </section>

              <section>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-700">Bill History</h3>
                {(historyBill.revisions || []).length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500">No bill revisions recorded.</p>
                ) : (
                  <div className="space-y-2">
                    {[...(historyBill.revisions || [])].reverse().map(revision => (
                      <div key={`${revision.version}-${revision.date}`} className="rounded-lg border border-slate-200 px-3 py-2">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-bold text-slate-800">Version {revision.version}</span>
                          <span className="text-slate-500">{revision.date}</span>
                        </div>
                        <p className="text-slate-600 mt-1">{revision.summary}</p>
                        <p className="text-[11px] text-slate-400 mt-1">By {revision.changedBy}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {paymentBill && (
        <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <CircleDollarSign className="w-5 h-5 text-emerald-600" />
                Record Payment — {paymentBill.billNumber}
              </h2>
              <button onClick={closePaymentModal} className="p-1 text-slate-400 hover:text-slate-800" aria-label="Close payment form">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Payment Date *</label>
                <input type="date" required value={paymentDate} onChange={e => setPaymentDate(e.target.value)} className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Amount Paid (₹) *</label>
                <input type="number" required min="0.01" max={paymentBill.pendingBalance || undefined} step="0.01" value={paymentAmount} onChange={e => setPaymentAmount(e.target.value)} className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5" />
                <p className="text-[11px] text-amber-700 mt-1">Pending balance: {formatINR(paymentBill.pendingBalance)}</p>
              </div>
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Payment Method *</label>
                <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value as PaymentMethod)} className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5">
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Reference Number</label>
                <input value={paymentReference} onChange={e => setPaymentReference(e.target.value)} placeholder="UPI / cheque / transaction reference" className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Remarks</label>
                <input value={paymentRemarks} onChange={e => setPaymentRemarks(e.target.value)} placeholder="Optional payment note" className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5" />
              </div>
              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
                <button type="button" onClick={closePaymentModal} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-600 text-white font-bold rounded-xl shadow">
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
