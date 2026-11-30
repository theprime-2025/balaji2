// Sri Balaji Borewells - Expense Management Module
import React, { useState } from 'react';
import { DollarSign, Plus, Search, Trash2, Pencil, X, Eye, Truck, User, ShoppingBag, Store } from 'lucide-react';
import { ExpenseRecord, ExpenseCategory, RationItem, RationDetails } from '../../types';
import { repository } from '../../services/repository';
import { formatINR } from '../../utils/depthCalculator';
import { useAuth } from '../../context/AuthContext';

interface RationItemForm {
  id: string;
  itemName: string;
  quantity: string | number;
  unit: string;
  ratePerUnit: string | number;
  amount: string | number;
}

const COMMON_RATION_ITEMS = [
  'Rice (ಅಕ್ಕಿ)',
  'Ragi (ರಾಗಿ)',
  'Atta / Wheat Flour',
  'Cooking Oil',
  'Toor Dal / Dal',
  'Sugar (ಸಕ್ಕರೆ)',
  'Tea Powder / Coffee',
  'Vegetables & Onions',
  'Spices / Masala',
  'Gas Cylinder',
  'Salt (ಉಪ್ಪು)',
  'Chilli Powder',
];

const COMMON_RATION_UNITS = [
  'Kg',
  'Liter',
  'Bag',
  'Packet',
  'Quintal',
  'Box',
  'Piece',
  'Tin',
  'Gram',
];

const createEmptyRationItem = (index: number): RationItemForm => ({
  id: `item-${Date.now()}-${index}-${Math.random().toString(36).substring(2, 6)}`,
  itemName: '',
  quantity: '',
  unit: 'Kg',
  ratePerUnit: '',
  amount: '',
});

export const ExpensesManager: React.FC = () => {
  const { canDelete, currentUser } = useAuth();
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(() => repository.getExpenses());
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [scopeFilter, setScopeFilter] = useState('ALL');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);

  // View Details Modal State
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [viewingExpense, setViewingExpense] = useState<ExpenseRecord | null>(null);

  // Form State
  const borewells = repository.getBorewells();
  const [amount, setAmount] = useState<string | number>('');
  const [category, setCategory] = useState<ExpenseCategory>('Fuel');
  const [expenseDate, setExpenseDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [description, setDescription] = useState<string>('');
  const [selectedBorewellId, setSelectedBorewellId] = useState<string>('general');
  const [vehicleNumber, setVehicleNumber] = useState<string>('');
  const [managerName, setManagerName] = useState<string>('');

  // Ration-specific Form State
  const [rationVendor, setRationVendor] = useState<string>('');
  const [rationRemarks, setRationRemarks] = useState<string>('');
  const [rationItems, setRationItems] = useState<RationItemForm[]>([createEmptyRationItem(1)]);
  const [isTotalManuallyEdited, setIsTotalManuallyEdited] = useState<boolean>(false);

  const refreshExpenses = () => {
    setExpenses([...repository.getExpenses()]);
  };

  const totalExpense = expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const filteredExpenses = expenses.filter(e => {
    const q = searchTerm.toLowerCase().trim();
    const matchesRation = e.rationDetails ? (
      (Boolean(e.rationDetails.vendorName && e.rationDetails.vendorName.toLowerCase().includes(q))) ||
      (Boolean(e.rationDetails.remarks && e.rationDetails.remarks.toLowerCase().includes(q))) ||
      Boolean(e.rationDetails.items?.some(item =>
        item.itemName.toLowerCase().includes(q) ||
        item.unit.toLowerCase().includes(q) ||
        String(item.quantity).includes(q) ||
        String(item.ratePerUnit).includes(q) ||
        String(item.amount).includes(q)
      ))
    ) : false;

    const matchesSearch =
      !q ||
      e.description.toLowerCase().includes(q) ||
      (e.borewellCode && e.borewellCode.toLowerCase().includes(q)) ||
      e.category.toLowerCase().includes(q) ||
      (Boolean(e.vehicleNumber && e.vehicleNumber.toLowerCase().includes(q))) ||
      (Boolean(e.managerName && e.managerName.toLowerCase().includes(q))) ||
      matchesRation;

    const matchesCat = categoryFilter === 'ALL' || e.category === categoryFilter;
    const matchesScope = scopeFilter === 'ALL'
      || (scopeFilter === 'GENERAL' ? !e.borewellId && !e.borewellCode : e.borewellId === scopeFilter);
    return matchesSearch && matchesCat && matchesScope;
  });

  const handleOpenNew = () => {
    setEditingExpenseId(null);
    setAmount('');
    setCategory('Fuel');
    setExpenseDate(new Date().toISOString().split('T')[0]);
    setDescription('');
    setSelectedBorewellId('general');
    setVehicleNumber('');
    setManagerName('');
    setRationVendor('');
    setRationRemarks('');
    setIsTotalManuallyEdited(false);
    setRationItems([createEmptyRationItem(1)]);
    setIsAddModalOpen(true);
  };

  const handleEdit = (exp: ExpenseRecord) => {
    setEditingExpenseId(exp.id);
    setAmount(exp.amount);
    setCategory(exp.category);
    setExpenseDate(exp.expenseDate);
    setDescription(exp.description);
    setSelectedBorewellId(exp.borewellId || 'general');
    setVehicleNumber(exp.vehicleNumber || '');
    setManagerName(exp.managerName || '');

    if (exp.category === 'Ration') {
      setRationVendor(exp.rationDetails?.vendorName || '');
      setRationRemarks(exp.rationDetails?.remarks || '');
      if (exp.rationDetails?.items && exp.rationDetails.items.length > 0) {
        setRationItems(exp.rationDetails.items.map(item => ({
          id: item.id,
          itemName: item.itemName,
          quantity: item.quantity,
          unit: item.unit,
          ratePerUnit: item.ratePerUnit,
          amount: item.amount,
        })));
      } else {
        setRationItems([createEmptyRationItem(1)]);
      }
      setIsTotalManuallyEdited(true);
    } else {
      setRationVendor('');
      setRationRemarks('');
      setIsTotalManuallyEdited(false);
      setRationItems([createEmptyRationItem(1)]);
    }

    setIsAddModalOpen(true);
  };

  const handleViewDetails = (exp: ExpenseRecord) => {
    setViewingExpense(exp);
    setIsViewModalOpen(true);
  };

  const handleDelete = (exp: ExpenseRecord) => {
    if (!canDelete) {
      alert('Only the Owner can delete expense entries.');
      return;
    }
    const confirmed = window.confirm(`Delete expense "${exp.description}" (${formatINR(exp.amount)})?`);
    if (!confirmed) return;

    repository.deleteExpense(exp.id, currentUser.name);
    refreshExpenses();
  };

  // Ration items handlers
  const handleAddRationItem = () => {
    setRationItems(prev => [...prev, createEmptyRationItem(prev.length + 1)]);
  };

  const handleRemoveRationItem = (id: string) => {
    if (rationItems.length <= 1) return;
    setRationItems(prev => {
      const updated = prev.filter(item => item.id !== id);
      if (!isTotalManuallyEdited) {
        const sum = updated.reduce((s, it) => s + (Number(it.amount) || 0), 0);
        setAmount(sum > 0 ? sum : '');
      }
      return updated;
    });
  };

  const handleRationItemChange = (id: string, field: keyof RationItemForm, val: string | number) => {
    setRationItems(prev => {
      const next = prev.map(item => {
        if (item.id !== id) return item;
        const updated = { ...item, [field]: val };
        // Auto-calculate item amount from quantity * ratePerUnit
        if (field === 'quantity' || field === 'ratePerUnit') {
          const q = field === 'quantity' ? Number(val) : Number(item.quantity);
          const r = field === 'ratePerUnit' ? Number(val) : Number(item.ratePerUnit);
          if (q > 0 && r > 0) {
            updated.amount = Math.round(q * r * 100) / 100;
          }
        }
        return updated;
      });

      // If user hasn't overridden total amount manually, auto-calculate overall total
      if (!isTotalManuallyEdited) {
        const sum = next.reduce((s, it) => s + (Number(it.amount) || 0), 0);
        setAmount(sum > 0 ? Math.round(sum * 100) / 100 : '');
      }

      return next;
    });
  };

  const handleCategoryChange = (newCategory: ExpenseCategory) => {
    setCategory(newCategory);
    if (newCategory === 'Ration') {
      if (rationItems.length === 0 || (rationItems.length === 1 && !rationItems[0].itemName && !rationItems[0].amount)) {
        setRationItems([createEmptyRationItem(1)]);
      }
    }
  };

  const calculatedRationTotal = rationItems.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();

    const isBw = selectedBorewellId !== 'general';
    const targetBw = isBw ? borewells.find(b => b.id === selectedBorewellId) : null;
    const cleanVehicleNumber = vehicleNumber.trim() ? vehicleNumber.trim().toUpperCase() : undefined;
    const cleanManagerName = managerName.trim() ? managerName.trim() : undefined;

    if (category === 'Ration') {
      // Validate ration items
      const validItems = rationItems.filter(item => item.itemName.trim() || Number(item.amount) > 0);
      if (validItems.length === 0) {
        alert('Please enter at least one ration item (e.g. Rice, Oil, Dal) with name and amount.');
        return;
      }

      const itemsSum = validItems.reduce((s, it) => s + (Number(it.amount) || 0), 0);
      const numAmount = Number(amount) > 0 ? Number(amount) : itemsSum;

      if (!Number.isFinite(numAmount) || numAmount <= 0) {
        alert('Please enter a valid expense amount or item quantities and rates.');
        return;
      }

      // Auto-generate rich description if empty
      const itemsText = validItems.map(it => `${it.itemName} (${it.quantity || 1} ${it.unit || 'Kg'})`).join(', ');
      const autoDesc = `${rationVendor ? `${rationVendor}: ` : ''}${itemsText}${rationRemarks ? ` [${rationRemarks}]` : ''}` || 'Ration Purchase';
      const finalDesc = description.trim() || autoDesc;

      const rationDetails: RationDetails = {
        vendorName: rationVendor.trim() || undefined,
        remarks: rationRemarks.trim() || undefined,
        items: validItems.map(it => ({
          id: it.id,
          itemName: it.itemName.trim(),
          quantity: Number(it.quantity) || 1,
          unit: it.unit.trim() || 'Kg',
          ratePerUnit: Number(it.ratePerUnit) || 0,
          amount: Number(it.amount) || ((Number(it.quantity) || 1) * (Number(it.ratePerUnit) || 0)),
        })),
      };

      if (editingExpenseId) {
        const existing = expenses.find(exp => exp.id === editingExpenseId);
        const updatedExp: ExpenseRecord = {
          id: editingExpenseId,
          expenseDate,
          category: 'Ration',
          amount: numAmount,
          borewellId: targetBw?.id,
          borewellCode: targetBw?.borewellCode,
          description: finalDesc,
          vehicleNumber: cleanVehicleNumber,
          managerName: cleanManagerName,
          createdBy: existing?.createdBy || currentUser.name,
          createdDate: existing?.createdDate || new Date().toISOString().split('T')[0],
          rationDetails,
        };
        repository.saveExpense(updatedExp, currentUser.name);
      } else {
        const newExp: ExpenseRecord = {
          id: `exp-${Date.now()}`,
          expenseDate,
          category: 'Ration',
          amount: numAmount,
          borewellId: targetBw?.id,
          borewellCode: targetBw?.borewellCode,
          description: finalDesc,
          vehicleNumber: cleanVehicleNumber,
          managerName: cleanManagerName,
          createdBy: currentUser.name,
          createdDate: new Date().toISOString().split('T')[0],
          rationDetails,
        };
        repository.saveExpense(newExp, currentUser.name);
      }
    } else {
      // Standard Expense
      const numAmount = Number(amount);
      if (!Number.isFinite(numAmount) || numAmount <= 0) {
        alert('Please enter a valid expense amount.');
        return;
      }
      if (!description.trim()) {
        alert('Please enter expense description');
        return;
      }

      if (editingExpenseId) {
        const existing = expenses.find(exp => exp.id === editingExpenseId);
        const updatedExp: ExpenseRecord = {
          id: editingExpenseId,
          expenseDate,
          category,
          amount: numAmount,
          borewellId: targetBw?.id,
          borewellCode: targetBw?.borewellCode,
          description: description.trim(),
          vehicleNumber: cleanVehicleNumber,
          managerName: cleanManagerName,
          createdBy: existing?.createdBy || currentUser.name,
          createdDate: existing?.createdDate || new Date().toISOString().split('T')[0],
        };
        repository.saveExpense(updatedExp, currentUser.name);
      } else {
        const newExp: ExpenseRecord = {
          id: `exp-${Date.now()}`,
          expenseDate,
          category,
          amount: numAmount,
          borewellId: targetBw?.id,
          borewellCode: targetBw?.borewellCode,
          description: description.trim(),
          vehicleNumber: cleanVehicleNumber,
          managerName: cleanManagerName,
          createdBy: currentUser.name,
          createdDate: new Date().toISOString().split('T')[0],
        };
        repository.saveExpense(newExp, currentUser.name);
      }
    }

    setIsAddModalOpen(false);
    setEditingExpenseId(null);
    setAmount('');
    setDescription('');
    setVehicleNumber('');
    setManagerName('');
    refreshExpenses();
  };

  return (
    <div className="space-y-4">
      {/* Suggestions datalists for Ration inputs */}
      <datalist id="common-ration-items">
        {COMMON_RATION_ITEMS.map((item, idx) => (
          <option key={idx} value={item} />
        ))}
      </datalist>
      <datalist id="common-ration-units">
        {COMMON_RATION_UNITS.map((u, idx) => (
          <option key={idx} value={u} />
        ))}
      </datalist>

      {/* Top Banner */}
      <div className="bg-white rounded-2xl p-4 md:p-5 border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Operational Expenses</h1>
          <p className="text-xs text-slate-500">
            Total business &amp; rig expenditures recorded: <strong className="text-amber-700">{formatINR(totalExpense)}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          {/* Search */}
          <div className="relative flex-1 md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search description, vehicle, manager, items..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          {/* Category Filter */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All Categories</option>
            <option value="Fuel">Fuel (Diesel / Oil)</option>
            <option value="Labour">Labour &amp; Crew Batta</option>
            <option value="Repairs">Repairs &amp; Spares</option>
            <option value="Transport">Transport &amp; Toll</option>
            <option value="Materials">Materials</option>
            <option value="Equipment">Equipment</option>
            <option value="Ration">Ration (Food &amp; Groceries)</option>
            <option value="Other">Other</option>
          </select>

          <button
            onClick={handleOpenNew}
            className="px-4 py-2 bg-[#191f2d] hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Record Expense
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <span className="mr-1 shrink-0 text-[10px] font-bold uppercase tracking-wide text-slate-500">Quick filters</span>
        {[
          { id: 'ALL', label: `All (${formatINR(totalExpense)})` },
          ...borewells.map(borewell => ({
            id: borewell.id,
            label: `${borewell.machineDetails.split(' ')[0] || borewell.borewellCode} (${formatINR(expenses.filter(expense => expense.borewellId === borewell.id).reduce((total, expense) => total + (Number(expense.amount) || 0), 0))})`,
          })),
          { id: 'GENERAL', label: `General (${formatINR(expenses.filter(expense => !expense.borewellId && !expense.borewellCode).reduce((total, expense) => total + (Number(expense.amount) || 0), 0))})` },
        ].map(option => (
          <button
            key={option.id}
            type="button"
            onClick={() => setScopeFilter(option.id)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors ${
              scopeFilter === option.id ? 'bg-[#191f2d] text-white' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {/* Expenses Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                <th className="p-3.5">Date</th>
                <th className="p-3.5">Category</th>
                <th className="p-3.5">Description / Items</th>
                <th className="p-3.5">Vehicle / Manager</th>
                <th className="p-3.5">Connected Borewell</th>
                <th className="p-3.5 text-right">Amount (₹)</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    No expense records found.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map(exp => (
                  <tr key={exp.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-3.5 text-slate-600 whitespace-nowrap">{exp.expenseDate}</td>
                    <td className="p-3.5">
                      {exp.category === 'Ration' ? (
                        <span className="px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-full font-bold text-[11px] inline-flex items-center gap-1">
                          <ShoppingBag className="w-3 h-3 text-emerald-600" />
                          Ration
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 bg-slate-100 rounded-full text-slate-800 font-semibold text-[11px]">
                          {exp.category}
                        </span>
                      )}
                    </td>
                    <td className="p-3.5">
                      <div className="font-semibold text-slate-900">{exp.description}</div>
                      {exp.category === 'Ration' && exp.rationDetails && (
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          {exp.rationDetails.vendorName && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded font-medium">
                              <Store className="w-3 h-3 text-slate-500" />
                              {exp.rationDetails.vendorName}
                            </span>
                          )}
                          {exp.rationDetails.items && exp.rationDetails.items.length > 0 && (
                            <span className="text-[10px] bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded font-bold">
                              {exp.rationDetails.items.length} {exp.rationDetails.items.length === 1 ? 'item' : 'items'}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      {exp.vehicleNumber || exp.managerName ? (
                        <div className="flex flex-col gap-1">
                          {exp.vehicleNumber && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                              <Truck className="w-3 h-3 text-amber-600" />
                              {exp.vehicleNumber}
                            </span>
                          )}
                          {exp.managerName && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                              <User className="w-3 h-3 text-slate-500" />
                              {exp.managerName}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400 italic text-[11px]">—</span>
                      )}
                    </td>
                    <td className="p-3.5">
                      {exp.borewellCode ? (
                        <span className="font-mono text-cyan-800 font-bold">{exp.borewellCode}</span>
                      ) : (
                        <span className="text-slate-400 italic">General Overhead</span>
                      )}
                    </td>
                    <td className="p-3.5 text-right font-mono font-black text-slate-900 text-sm">
                      {formatINR(exp.amount)}
                    </td>
                    <td className="p-3.5 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleViewDetails(exp)}
                          className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                          title="View Expense Details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleEdit(exp)}
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                          title="Edit Expense"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {canDelete && (
                          <button
                            onClick={() => handleDelete(exp)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Delete Expense"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record / Edit Expense Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 animate-in fade-in">
          <div
            className={`bg-white rounded-2xl shadow-2xl border border-slate-200 w-full ${
              category === 'Ration' ? 'max-w-3xl' : 'max-w-lg'
            } p-5 md:p-6 max-h-[92vh] overflow-y-auto`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4 sticky top-0 bg-white z-10">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                {category === 'Ration' ? (
                  <ShoppingBag className="w-5 h-5 text-emerald-600" />
                ) : (
                  <DollarSign className="w-5 h-5 text-amber-600" />
                )}
                {editingExpenseId
                  ? (category === 'Ration' ? 'Edit Ration Expense' : 'Edit Business Expense')
                  : (category === 'Ration' ? 'Record Ration Expense' : 'Record Business Expense')}
              </h2>
              <button
                onClick={() => {
                  setIsAddModalOpen(false);
                  setEditingExpenseId(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="space-y-4 text-xs">
              {/* Category Selector */}
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  Expense Category <span className="text-red-500">*</span>
                </label>
                <select
                  value={category}
                  onChange={(e) => handleCategoryChange(e.target.value as ExpenseCategory)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 font-semibold text-slate-900"
                >
                  <option value="Fuel">Fuel (Diesel / Engine Oil)</option>
                  <option value="Labour">Labour &amp; Crew Batta</option>
                  <option value="Repairs">Repairs &amp; Maintenance</option>
                  <option value="Transport">Transport &amp; Toll</option>
                  <option value="Materials">Materials &amp; Hardware</option>
                  <option value="Equipment">Equipment &amp; Bits</option>
                  <option value="Ration">Ration (Food &amp; Groceries)</option>
                  <option value="Other">Other Expenses</option>
                </select>
              </div>

              {/* Vehicle / Lorry Number & Manager Name (Works for ALL categories including Ration) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1 flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-amber-600" />
                    Vehicle / Lorry Number <span className="text-slate-400 font-normal lowercase">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value)}
                    placeholder="e.g. KA16 AB 1234"
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs uppercase font-mono font-bold text-slate-900 placeholder:normal-case placeholder:font-normal"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-slate-600" />
                    Manager Name <span className="text-slate-400 font-normal lowercase">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={managerName}
                    onChange={(e) => setManagerName(e.target.value)}
                    placeholder="e.g. Ramesh"
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs text-slate-900 font-semibold"
                  />
                </div>
              </div>

              {/* RATION SPECIALIZED FORM */}
              {category === 'Ration' ? (
                <div className="space-y-4">
                  {/* Shop/Vendor & Date & Borewell */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 uppercase mb-1 flex items-center gap-1.5">
                        <Store className="w-3.5 h-3.5 text-emerald-600" />
                        Shop / Vendor Name <span className="text-slate-400 font-normal lowercase">(optional)</span>
                      </label>
                      <input
                        type="text"
                        value={rationVendor}
                        onChange={(e) => setRationVendor(e.target.value)}
                        placeholder="e.g. Sri Lakshmi Provision Store"
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 uppercase mb-1">
                        Date <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="date"
                        required
                        value={expenseDate}
                        onChange={(e) => setExpenseDate(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 uppercase mb-1">
                      Borewell / Project <span className="text-slate-400 font-normal lowercase">(optional)</span>
                    </label>
                    <select
                      value={selectedBorewellId}
                      onChange={(e) => setSelectedBorewellId(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 font-semibold text-slate-900"
                    >
                      <option value="general">General Workshop / Rig Crew Food</option>
                      {borewells.map(b => (
                        <option key={b.id} value={b.id}>
                          {b.borewellCode} – {b.customerName} ({b.location})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Multiple Ration Items List */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800 uppercase tracking-wide text-[11px] flex items-center gap-1.5">
                        <ShoppingBag className="w-4 h-4 text-emerald-600" />
                        Ration Purchased Items ({rationItems.length})
                      </span>
                      <span className="text-[11px] text-slate-500 font-medium">
                        Auto calculates: Qty × Rate = Amount
                      </span>
                    </div>

                    {/* Table Header for Desktop */}
                    <div className="hidden sm:grid grid-cols-12 gap-2 text-[10px] font-bold text-slate-600 uppercase px-2 py-1 bg-slate-100 rounded-lg">
                      <div className="col-span-4">Item Name (Rice, Oil, Dal...) *</div>
                      <div className="col-span-2">Quantity</div>
                      <div className="col-span-2">Unit</div>
                      <div className="col-span-2">Rate/Unit (₹)</div>
                      <div className="col-span-2 text-right">Amount (₹)</div>
                    </div>

                    {/* Item Rows */}
                    <div className="space-y-2.5">
                      {rationItems.map((item, index) => (
                        <div
                          key={item.id}
                          className="bg-white border border-slate-200 rounded-xl p-3 sm:p-2 sm:grid sm:grid-cols-12 gap-2 items-center shadow-xs space-y-2 sm:space-y-0"
                        >
                          {/* Item Name */}
                          <div className="sm:col-span-4">
                            <label className="block sm:hidden text-[10px] font-bold text-slate-500 uppercase mb-1">
                              Item #{index + 1} Name *
                            </label>
                            <input
                              type="text"
                              required={index === 0}
                              list="common-ration-items"
                              value={item.itemName}
                              onChange={(e) => handleRationItemChange(item.id, 'itemName', e.target.value)}
                              placeholder="e.g. Rice, Dal, Cooking Oil"
                              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-900 font-semibold"
                            />
                          </div>

                          {/* Mobile 2x2 grid for Qty, Unit, Rate, Amount */}
                          <div className="sm:contents grid grid-cols-2 sm:grid-cols-8 gap-2">
                            {/* Quantity */}
                            <div className="sm:col-span-2">
                              <label className="block sm:hidden text-[10px] font-bold text-slate-500 uppercase mb-1">
                                Quantity
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={item.quantity}
                                onChange={(e) => handleRationItemChange(item.id, 'quantity', e.target.value)}
                                placeholder="Qty"
                                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs font-mono font-bold text-slate-900"
                              />
                            </div>

                            {/* Unit */}
                            <div className="sm:col-span-2">
                              <label className="block sm:hidden text-[10px] font-bold text-slate-500 uppercase mb-1">
                                Unit
                              </label>
                              <input
                                type="text"
                                list="common-ration-units"
                                value={item.unit}
                                onChange={(e) => handleRationItemChange(item.id, 'unit', e.target.value)}
                                placeholder="Kg / Bag"
                                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-900 font-semibold"
                              />
                            </div>

                            {/* Rate Per Unit */}
                            <div className="sm:col-span-2">
                              <label className="block sm:hidden text-[10px] font-bold text-slate-500 uppercase mb-1">
                                Rate / Unit (₹)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={item.ratePerUnit}
                                onChange={(e) => handleRationItemChange(item.id, 'ratePerUnit', e.target.value)}
                                placeholder="Rate"
                                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs font-mono font-bold text-slate-900"
                              />
                            </div>

                            {/* Item Amount with remove button */}
                            <div className="sm:col-span-2 flex items-center gap-1.5 justify-end">
                              <div className="w-full">
                                <label className="block sm:hidden text-[10px] font-bold text-slate-500 uppercase mb-1">
                                  Amount (₹)
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={item.amount}
                                  onChange={(e) => handleRationItemChange(item.id, 'amount', e.target.value)}
                                  placeholder="Amount"
                                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs font-mono font-black text-slate-900 text-right sm:text-right"
                                />
                              </div>
                              {rationItems.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveRationItem(item.id)}
                                  className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer shrink-0 mt-4 sm:mt-0"
                                  title="Remove item"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Add Another Item Button */}
                    <button
                      type="button"
                      onClick={handleAddRationItem}
                      className="w-full py-2 bg-white hover:bg-slate-100 text-slate-800 font-bold rounded-xl border border-dashed border-slate-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4 text-emerald-600" /> Add Another Item
                    </button>
                  </div>

                  {/* Summary & Overall Total Amount */}
                  <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50/70 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-600 block">Total Items</span>
                      <span className="text-sm font-black font-mono text-slate-900">{rationItems.length} Items</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-600 block">Items Sum</span>
                      <span className="text-sm font-black font-mono text-slate-900">{formatINR(calculatedRationTotal)}</span>
                    </div>
                    <div>
                      <label className="text-[10px] uppercase font-bold text-emerald-950 block mb-1">
                        Total Expense Amount (₹) <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="number"
                        required
                        min="1"
                        step="any"
                        value={amount !== '' ? amount : (calculatedRationTotal > 0 ? calculatedRationTotal : '')}
                        onChange={(e) => {
                          setIsTotalManuallyEdited(true);
                          setAmount(e.target.value);
                        }}
                        placeholder="Total ₹"
                        className="w-full bg-white border-2 border-emerald-500 focus:border-emerald-600 rounded-lg p-2 font-mono text-base font-black text-emerald-950 text-right"
                      />
                      <span className="text-[9px] text-emerald-800 block mt-0.5 text-right font-medium">
                        {isTotalManuallyEdited ? 'Manually adjusted total' : 'Auto-calculated from items'}
                      </span>
                    </div>
                  </div>

                  {/* Optional Remarks & Description */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 uppercase mb-1">
                        Remarks <span className="text-slate-400 font-normal lowercase">(optional)</span>
                      </label>
                      <input
                        type="text"
                        value={rationRemarks}
                        onChange={(e) => setRationRemarks(e.target.value)}
                        placeholder="e.g. Month end ration for Rig 104"
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 uppercase mb-1">
                        Description Override <span className="text-slate-400 font-normal lowercase">(optional)</span>
                      </label>
                      <input
                        type="text"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Leave blank to auto-generate from items"
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-900"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                /* STANDARD NON-RATION EXPENSE FORM */
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 uppercase mb-1">
                        Amount (₹) <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="number"
                        required
                        min="1"
                        step="any"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="e.g. 3500"
                        className="w-full bg-slate-50 border-2 border-slate-300 focus:border-blue-500 rounded-lg p-2 font-mono text-base font-black text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 uppercase mb-1">
                        Date <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="date"
                        required
                        value={expenseDate}
                        onChange={(e) => setExpenseDate(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 uppercase mb-1">
                      Connect to Borewell Project <span className="text-slate-400 font-normal lowercase">(optional)</span>
                    </label>
                    <select
                      value={selectedBorewellId}
                      onChange={(e) => setSelectedBorewellId(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 font-semibold text-slate-900"
                    >
                      <option value="general">General Workshop / Company Overhead</option>
                      {borewells.map(b => (
                        <option key={b.id} value={b.id}>
                          {b.borewellCode} – {b.customerName} ({b.location})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 uppercase mb-1">
                      Description <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="e.g. 150 Ltr diesel for Rig-104 compressor"
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-900"
                    />
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3 sticky bottom-0 bg-white">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddModalOpen(false);
                    setEditingExpenseId(null);
                  }}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-5 py-2.5 ${
                    category === 'Ration' ? 'bg-emerald-700 hover:bg-emerald-600' : 'bg-[#191f2d] hover:bg-slate-800'
                  } text-white font-bold rounded-xl shadow flex items-center gap-1.5 cursor-pointer`}
                >
                  {editingExpenseId ? 'Update Expense' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Expense Details Modal */}
      {isViewModalOpen && viewingExpense && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div className="flex items-center gap-2">
                {viewingExpense.category === 'Ration' ? (
                  <ShoppingBag className="w-5 h-5 text-emerald-600" />
                ) : (
                  <DollarSign className="w-5 h-5 text-amber-600" />
                )}
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Expense Details
                  </h2>
                  <div className="text-[11px] text-slate-500">
                    Recorded on {viewingExpense.expenseDate}
                  </div>
                </div>
              </div>
              <button
                onClick={() => {
                  setIsViewModalOpen(false);
                  setViewingExpense(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Category, Borewell and Amount Header */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Category</span>
                  <div className="mt-0.5">
                    {viewingExpense.category === 'Ration' ? (
                      <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded-full font-bold text-xs inline-flex items-center gap-1">
                        <ShoppingBag className="w-3.5 h-3.5 text-emerald-700" />
                        Ration
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 bg-slate-200 text-slate-800 rounded-full font-bold text-xs">
                        {viewingExpense.category}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 text-slate-600">
                    <strong className="text-slate-800">Connected:</strong>{' '}
                    {viewingExpense.borewellCode ? (
                      <span className="font-mono text-cyan-800 font-bold">{viewingExpense.borewellCode}</span>
                    ) : (
                      <span className="italic text-slate-500">General Overhead</span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Expense Amount</span>
                  <span className="text-xl font-black font-mono text-slate-900 block mt-0.5">
                    {formatINR(viewingExpense.amount)}
                  </span>
                </div>
              </div>

              {/* Vehicle & Manager Details (if provided) */}
              {(viewingExpense.vehicleNumber || viewingExpense.managerName) && (
                <div className="bg-amber-50/70 rounded-xl border border-amber-200 p-3.5 space-y-2">
                  <span className="text-[10px] uppercase font-bold text-amber-900 block">Vehicle &amp; Manager Details</span>
                  <div className="grid grid-cols-2 gap-2">
                    {viewingExpense.vehicleNumber && (
                      <div>
                        <span className="text-[10px] text-slate-500 block">Vehicle / Lorry No:</span>
                        <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-900 mt-0.5">
                          <Truck className="w-3.5 h-3.5 text-amber-600" />
                          {viewingExpense.vehicleNumber}
                        </span>
                      </div>
                    )}
                    {viewingExpense.managerName && (
                      <div>
                        <span className="text-[10px] text-slate-500 block">Manager:</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-900 mt-0.5">
                          <User className="w-3.5 h-3.5 text-slate-600" />
                          {viewingExpense.managerName}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* RATION DETAILS SECTION */}
              {viewingExpense.category === 'Ration' && viewingExpense.rationDetails && (
                <div className="space-y-3">
                  {/* Shop Vendor & Remarks */}
                  {(viewingExpense.rationDetails.vendorName || viewingExpense.rationDetails.remarks) && (
                    <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-1.5">
                      {viewingExpense.rationDetails.vendorName && (
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <Store className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span className="font-bold">Shop / Vendor:</span>
                          <span className="font-semibold">{viewingExpense.rationDetails.vendorName}</span>
                        </div>
                      )}
                      {viewingExpense.rationDetails.remarks && (
                        <div className="text-slate-600">
                          <strong className="text-slate-700">Remarks:</strong> {viewingExpense.rationDetails.remarks}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Ration Itemized Table */}
                  {viewingExpense.rationDetails.items && viewingExpense.rationDetails.items.length > 0 && (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="bg-slate-100 px-3 py-2 font-bold text-slate-700 uppercase text-[10px] flex items-center justify-between">
                        <span>Ration Items ({viewingExpense.rationDetails.items.length})</span>
                        <span>Item Breakdown</span>
                      </div>
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 text-[10px] uppercase font-bold">
                            <th className="p-2.5">#</th>
                            <th className="p-2.5">Item Name</th>
                            <th className="p-2.5 text-right">Quantity</th>
                            <th className="p-2.5">Unit</th>
                            <th className="p-2.5 text-right">Rate (₹)</th>
                            <th className="p-2.5 text-right">Total (₹)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {viewingExpense.rationDetails.items.map((item, idx) => (
                            <tr key={item.id || idx} className="hover:bg-slate-50">
                              <td className="p-2.5 text-slate-400 font-mono">{idx + 1}</td>
                              <td className="p-2.5 font-bold text-slate-800">{item.itemName}</td>
                              <td className="p-2.5 text-right font-mono font-semibold">{item.quantity}</td>
                              <td className="p-2.5 text-slate-600">{item.unit}</td>
                              <td className="p-2.5 text-right font-mono text-slate-700">{formatINR(item.ratePerUnit)}</td>
                              <td className="p-2.5 text-right font-mono font-bold text-slate-900">{formatINR(item.amount)}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-emerald-50 border-t-2 border-emerald-200 font-bold text-slate-900">
                            <td colSpan={5} className="p-2.5 text-right uppercase text-[11px] text-emerald-950">
                              Total Ration Amount:
                            </td>
                            <td className="p-2.5 text-right font-mono text-sm font-black text-emerald-950">
                              {formatINR(viewingExpense.amount)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* General Description */}
              <div className="bg-white rounded-xl border border-slate-200 p-3">
                <span className="text-[10px] uppercase font-bold text-slate-500 block mb-1">Full Description</span>
                <p className="text-slate-800 font-medium leading-relaxed">{viewingExpense.description}</p>
              </div>

              {/* Audit Info */}
              <div className="text-[11px] text-slate-400 flex items-center justify-between pt-2 border-t border-slate-100">
                <span>Recorded by: <strong className="text-slate-600">{viewingExpense.createdBy}</strong></span>
                <span>Date: {viewingExpense.createdDate}</span>
              </div>

              {/* Modal Buttons */}
              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsViewModalOpen(false);
                    handleEdit(viewingExpense);
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow cursor-pointer flex items-center gap-1.5"
                >
                  <Pencil className="w-3.5 h-3.5" /> Edit Expense
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsViewModalOpen(false);
                    setViewingExpense(null);
                  }}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
