// Sri Balaji Borewells - Automatic Depth Calculator & Bill Generator Modal
import React, { useState, useEffect, useMemo } from 'react';
import { X, Calculator, Plus, Trash2, CheckCircle2, AlertTriangle, Layers, FileText, User, Disc } from 'lucide-react';
import { Borewell, Bill, BillType, Customer, DrillingRateConfig, OtherChargeItem } from '../../types';
import { calculateDepthCharges, formatINR, validateSlabsContinuity } from '../../utils/depthCalculator';
import { repository } from '../../services/repository';
import { useAuth } from '../../context/AuthContext';

interface BillGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBillCreated: (bill: Bill) => void;
  initialBorewell?: Borewell;
  initialBillType?: BillType;
  initialBill?: Bill;
}

export const BillGeneratorModal: React.FC<BillGeneratorModalProps> = ({
  isOpen,
  onClose,
  onBillCreated,
  initialBorewell,
  initialBillType = 'CUSTOMER',
  initialBill,
}) => {
  const { currentUser, canGenerateOwnerBill } = useAuth();
  const customers = repository.getCustomers();
  const borewells = repository.getBorewells();
  const defaultRates = repository.getCompanySettings().defaultRates;

  const [selectedBorewellId, setSelectedBorewellId] = useState<string>(
    initialBill?.borewellId || initialBorewell?.id || ''
  );
  const [billType, setBillType] = useState<BillType>(initialBill?.billType || initialBillType);
  const [billDate, setBillDate] = useState<string>(
    initialBill?.billDate || new Date().toISOString().split('T')[0]
  );
  const [customerNameInput, setCustomerNameInput] = useState<string>(
    initialBill?.customerName || initialBorewell?.customerName || ''
  );
  const [customerPhoneInput, setCustomerPhoneInput] = useState<string>(
    initialBill?.customerPhone || ''
  );
  const [customerAddressInput, setCustomerAddressInput] = useState<string>(
    initialBill?.customerAddress || initialBorewell?.location || ''
  );
  const [rockTypeInput, setRockTypeInput] = useState<string>(
    initialBill?.rockType || initialBorewell?.rockType || ''
  );
  const [managerNameInput, setManagerNameInput] = useState<string>(
    initialBill?.managerName || currentUser.name
  );

  // Borewell details & rate config
  const selectedBorewell = selectedBorewellId
    ? borewells.find(b => b.id === selectedBorewellId) || (initialBorewell?.id === selectedBorewellId ? initialBorewell : undefined)
    : undefined;
  const selectedCustomer = selectedBorewell
    ? customers.find(c => c.id === selectedBorewell.customerId)
    : undefined;

  const [totalDepth, setTotalDepth] = useState<number>(
    initialBill?.totalDepth || selectedBorewell?.totalDepth || 805
  );
  const [rateConfig, setRateConfig] = useState<DrillingRateConfig>(
    selectedBorewell?.rateConfig || defaultRates
  );

  // Additional Charges
  const [casingQty, setCasingQty] = useState<number>(initialBill?.calculation?.casingQty ?? 80);
  const [casingRate, setCasingRate] = useState<number>(
    initialBill?.calculation?.casingRate ?? rateConfig?.defaultCasingRate ?? 380
  );

  const [callerQty, setCallerQty] = useState<number>(initialBill?.calculation?.callerQty ?? 2);
  const [callerRate, setCallerRate] = useState<number>(
    initialBill?.calculation?.callerRate ?? rateConfig?.defaultCallerRate ?? 450
  );

  const [weldingQty, setWeldingQty] = useState<number>(initialBill?.calculation?.weldingQty ?? 4);
  const [weldingRate, setWeldingRate] = useState<number>(
    initialBill?.calculation?.weldingRate ?? rateConfig?.defaultWeldingRate ?? 250
  );

  const [mealsType, setMealsType] = useState<'fixed' | 'calculated'>(
    initialBill?.calculation?.mealsType || 'fixed'
  );
  const [mealsCharge, setMealsCharge] = useState<number>(
    initialBill?.calculation?.mealsCharge ?? rateConfig?.defaultMealsCharge ?? 1500
  );
  const [mealsQty, setMealsQty] = useState<number>(initialBill?.calculation?.mealsQty ?? 1);
  const [mealsRate, setMealsRate] = useState<number>(initialBill?.calculation?.mealsRate ?? 1500);

  const [transportType, setTransportType] = useState<'fixed' | 'calculated'>(
    initialBill?.calculation?.transportType || 'fixed'
  );
  const [transportCharge, setTransportCharge] = useState<number>(
    initialBill?.calculation?.transportCharge ?? rateConfig?.defaultTransportCharge ?? 2500
  );
  const [transportQty, setTransportQty] = useState<number>(initialBill?.calculation?.transportQty ?? 1);
  const [transportRate, setTransportRate] = useState<number>(initialBill?.calculation?.transportRate ?? 2500);

  const [reboreFlushingFeet, setReboreFlushingFeet] = useState<number>(() => {
    const existing = initialBill?.calculation?.otherCharges?.find(c => /flush|old\s*bore/i.test(c.description));
    if (existing) {
      const match = existing.description.match(/(\d+)\s*(?:ft|feet)?/i);
      if (match) return Number(match[1]);
    }
    return 0;
  });
  const [reboreFlushingRate, setReboreFlushingRate] = useState<number>(() => {
    const existing = initialBill?.calculation?.otherCharges?.find(c => /flush|old\s*bore/i.test(c.description));
    if (existing) {
      const match = existing.description.match(/@\s*₹?\s*(\d+)/i);
      if (match) return Number(match[1]);
      const matchFeet = existing.description.match(/(\d+)\s*(?:ft|feet)?/i);
      if (matchFeet && Number(matchFeet[1]) > 0) return Math.round(existing.amount / Number(matchFeet[1]));
    }
    return 75;
  });

  const [otherCharges, setOtherCharges] = useState<OtherChargeItem[]>(
    initialBill?.calculation?.otherCharges || [
      { id: 'item-1', description: 'Bore Cap with Lock', amount: 800 },
    ]
  );

  // Dedicated Editable Materials & Field Charges for OWNER BILL ONLY
  // 1. MS Heavy Casing Pipe (No fixed default rate)
  const [ownerCasingChoice, setOwnerCasingChoice] = useState<'none' | 'ms' | 'pvc' | 'both'>('none');
  const [ownerMsCasingQty, setOwnerMsCasingQty] = useState<number>(0);
  const [ownerMsCasingRate, setOwnerMsCasingRate] = useState<number>(0);
  const [ownerMsCasingAmount, setOwnerMsCasingAmount] = useState<number>(0);

  // 2. PVC Casing (Default rate: ₹100 per foot)
  const [ownerPvcCasingQty, setOwnerPvcCasingQty] = useState<number>(0);
  const [ownerPvcCasingRate, setOwnerPvcCasingRate] = useState<number>(100);
  const [ownerPvcCasingAmount, setOwnerPvcCasingAmount] = useState<number>(0);

  // 3. Joint Welding Charges
  const [ownerWeldingEnabled, setOwnerWeldingEnabled] = useState<boolean>(false);
  const [ownerWeldingQty, setOwnerWeldingQty] = useState<number>(0);
  const [ownerWeldingRate, setOwnerWeldingRate] = useState<number>(250);
  const [ownerWeldingAmount, setOwnerWeldingAmount] = useState<number>(0);

  // 4. Rig Transport
  const [ownerTransportEnabled, setOwnerTransportEnabled] = useState<boolean>(false);
  const [ownerTransportQty, setOwnerTransportQty] = useState<number>(1);
  const [ownerTransportRate, setOwnerTransportRate] = useState<number>(2500);
  const [ownerTransportAmount, setOwnerTransportAmount] = useState<number>(0);

  // 5. Hole – Rod (Default: 1 rod @ ₹1,000)
  const [ownerHoleRodEnabled, setOwnerHoleRodEnabled] = useState<boolean>(false);
  const [ownerHoleRodQty, setOwnerHoleRodQty] = useState<number>(1);
  const [ownerHoleRodRate, setOwnerHoleRodRate] = useState<number>(1000);
  const [ownerHoleRodAmount, setOwnerHoleRodAmount] = useState<number>(0);

  // 6. Timing (Default: 1 hour @ ₹15,000)
  const [ownerTimingEnabled, setOwnerTimingEnabled] = useState<boolean>(false);
  const [ownerTimingQty, setOwnerTimingQty] = useState<number>(1);
  const [ownerTimingRate, setOwnerTimingRate] = useState<number>(15000);
  const [ownerTimingAmount, setOwnerTimingAmount] = useState<number>(0);

  // 7. Timing Rod (Default: 1 rod @ ₹3,000)
  const [ownerTimingRodEnabled, setOwnerTimingRodEnabled] = useState<boolean>(false);
  const [ownerTimingRodQty, setOwnerTimingRodQty] = useState<number>(1);
  const [ownerTimingRodRate, setOwnerTimingRodRate] = useState<number>(3000);
  const [ownerTimingRodAmount, setOwnerTimingRodAmount] = useState<number>(0);

  // Owner Bill Handlers
  const handleOwnerMsCasingQtyChange = (qty: number) => {
    setOwnerMsCasingQty(qty);
    setOwnerMsCasingAmount(qty * ownerMsCasingRate);
  };
  const handleOwnerMsCasingRateChange = (rate: number) => {
    setOwnerMsCasingRate(rate);
    setOwnerMsCasingAmount(ownerMsCasingQty * rate);
  };
  const handleOwnerMsCasingAmountChange = (amount: number) => {
    setOwnerMsCasingAmount(amount);
  };

  const handleOwnerPvcCasingQtyChange = (qty: number) => {
    setOwnerPvcCasingQty(qty);
    setOwnerPvcCasingAmount(qty * ownerPvcCasingRate);
  };
  const handleOwnerPvcCasingRateChange = (rate: number) => {
    setOwnerPvcCasingRate(rate);
    setOwnerPvcCasingAmount(ownerPvcCasingQty * rate);
  };
  const handleOwnerPvcCasingAmountChange = (amount: number) => {
    setOwnerPvcCasingAmount(amount);
  };

  const handleOwnerCasingChoiceChange = (choice: 'none' | 'ms' | 'pvc' | 'both') => {
    setOwnerCasingChoice(choice);
    if (choice === 'none') {
      setOwnerMsCasingAmount(0);
      setOwnerPvcCasingAmount(0);
    } else if (choice === 'ms') {
      setOwnerPvcCasingAmount(0);
      if (ownerMsCasingQty > 0 && ownerMsCasingRate > 0) {
        setOwnerMsCasingAmount(ownerMsCasingQty * ownerMsCasingRate);
      }
    } else if (choice === 'pvc') {
      setOwnerMsCasingAmount(0);
      if (ownerPvcCasingQty > 0 && ownerPvcCasingRate > 0) {
        setOwnerPvcCasingAmount(ownerPvcCasingQty * ownerPvcCasingRate);
      }
    } else if (choice === 'both') {
      if (ownerMsCasingQty > 0 && ownerMsCasingRate > 0) {
        setOwnerMsCasingAmount(ownerMsCasingQty * ownerMsCasingRate);
      }
      if (ownerPvcCasingQty > 0 && ownerPvcCasingRate > 0) {
        setOwnerPvcCasingAmount(ownerPvcCasingQty * ownerPvcCasingRate);
      }
    }
  };

  const handleOwnerWeldingToggle = (enabled: boolean) => {
    setOwnerWeldingEnabled(enabled);
    if (enabled) {
      const q = ownerWeldingQty > 0 ? ownerWeldingQty : 4;
      const r = ownerWeldingRate > 0 ? ownerWeldingRate : 250;
      setOwnerWeldingQty(q);
      setOwnerWeldingRate(r);
      setOwnerWeldingAmount(q * r);
    } else {
      setOwnerWeldingAmount(0);
    }
  };
  const handleOwnerWeldingQtyChange = (qty: number) => {
    setOwnerWeldingQty(qty);
    setOwnerWeldingAmount(qty * ownerWeldingRate);
    if (qty > 0) setOwnerWeldingEnabled(true);
  };
  const handleOwnerWeldingRateChange = (rate: number) => {
    setOwnerWeldingRate(rate);
    setOwnerWeldingAmount(ownerWeldingQty * rate);
  };
  const handleOwnerWeldingAmountChange = (amount: number) => {
    setOwnerWeldingAmount(amount);
    if (amount > 0) setOwnerWeldingEnabled(true);
  };

  const handleOwnerTransportToggle = (enabled: boolean) => {
    setOwnerTransportEnabled(enabled);
    if (enabled) {
      const q = ownerTransportQty > 0 ? ownerTransportQty : 1;
      const r = ownerTransportRate > 0 ? ownerTransportRate : 2500;
      setOwnerTransportQty(q);
      setOwnerTransportRate(r);
      setOwnerTransportAmount(q * r);
    } else {
      setOwnerTransportAmount(0);
    }
  };
  const handleOwnerTransportQtyChange = (qty: number) => {
    setOwnerTransportQty(qty);
    setOwnerTransportAmount(qty * ownerTransportRate);
    if (qty > 0) setOwnerTransportEnabled(true);
  };
  const handleOwnerTransportRateChange = (rate: number) => {
    setOwnerTransportRate(rate);
    setOwnerTransportAmount(ownerTransportQty * rate);
  };
  const handleOwnerTransportAmountChange = (amount: number) => {
    setOwnerTransportAmount(amount);
    if (amount > 0) setOwnerTransportEnabled(true);
  };

  const handleOwnerHoleRodToggle = (enabled: boolean) => {
    setOwnerHoleRodEnabled(enabled);
    if (enabled) {
      const q = ownerHoleRodQty > 0 ? ownerHoleRodQty : 1;
      const r = ownerHoleRodRate > 0 ? ownerHoleRodRate : 1000;
      setOwnerHoleRodQty(q);
      setOwnerHoleRodRate(r);
      setOwnerHoleRodAmount(q * r);
    } else {
      setOwnerHoleRodAmount(0);
    }
  };
  const handleOwnerHoleRodQtyChange = (qty: number) => {
    setOwnerHoleRodQty(qty);
    setOwnerHoleRodAmount(qty * ownerHoleRodRate);
    if (qty > 0) setOwnerHoleRodEnabled(true);
  };
  const handleOwnerHoleRodRateChange = (rate: number) => {
    setOwnerHoleRodRate(rate);
    setOwnerHoleRodAmount(ownerHoleRodQty * rate);
  };
  const handleOwnerHoleRodAmountChange = (amount: number) => {
    setOwnerHoleRodAmount(amount);
    if (amount > 0) setOwnerHoleRodEnabled(true);
  };

  const handleOwnerTimingToggle = (enabled: boolean) => {
    setOwnerTimingEnabled(enabled);
    if (enabled) {
      const q = ownerTimingQty > 0 ? ownerTimingQty : 1;
      const r = ownerTimingRate > 0 ? ownerTimingRate : 15000;
      setOwnerTimingQty(q);
      setOwnerTimingRate(r);
      setOwnerTimingAmount(q * r);
    } else {
      setOwnerTimingAmount(0);
    }
  };
  const handleOwnerTimingQtyChange = (qty: number) => {
    setOwnerTimingQty(qty);
    setOwnerTimingAmount(qty * ownerTimingRate);
    if (qty > 0) setOwnerTimingEnabled(true);
  };
  const handleOwnerTimingRateChange = (rate: number) => {
    setOwnerTimingRate(rate);
    setOwnerTimingAmount(ownerTimingQty * rate);
  };
  const handleOwnerTimingAmountChange = (amount: number) => {
    setOwnerTimingAmount(amount);
    if (amount > 0) setOwnerTimingEnabled(true);
  };

  const handleOwnerTimingRodToggle = (enabled: boolean) => {
    setOwnerTimingRodEnabled(enabled);
    if (enabled) {
      const q = ownerTimingRodQty > 0 ? ownerTimingRodQty : 1;
      const r = ownerTimingRodRate > 0 ? ownerTimingRodRate : 3000;
      setOwnerTimingRodQty(q);
      setOwnerTimingRodRate(r);
      setOwnerTimingRodAmount(q * r);
    } else {
      setOwnerTimingRodAmount(0);
    }
  };
  const handleOwnerTimingRodQtyChange = (qty: number) => {
    setOwnerTimingRodQty(qty);
    setOwnerTimingRodAmount(qty * ownerTimingRodRate);
    if (qty > 0) setOwnerTimingRodEnabled(true);
  };
  const handleOwnerTimingRodRateChange = (rate: number) => {
    setOwnerTimingRodRate(rate);
    setOwnerTimingRodAmount(ownerTimingRodQty * rate);
  };
  const handleOwnerTimingRodAmountChange = (amount: number) => {
    setOwnerTimingRodAmount(amount);
    if (amount > 0) setOwnerTimingRodEnabled(true);
  };

  const [notes, setNotes] = useState<string>(
    initialBill?.notes || 'Standard 15 days payment terms after drilling completion.'
  );
  const [internalRemarks, setInternalRemarks] = useState<string>(
    initialBill?.internalRemarks || 'Rig performance verified. 100% depth logged.'
  );
  const [showRateEditor, setShowRateEditor] = useState<boolean>(false);

  // Reset all customer-specific form and payment state to clean zero state
  const resetToNewCustomer = () => {
    setSelectedBorewellId('');
    setCustomerNameInput('');
    setCustomerPhoneInput('');
    setCustomerAddressInput('');
    setRockTypeInput('');
    setBillDate(new Date().toISOString().split('T')[0]);
    const dRates = repository.getCompanySettings().defaultRates;
    setRateConfig(dRates);
    setTotalDepth(805);
    setCasingQty(80);
    setCasingRate(dRates.defaultCasingRate || 380);
    setCallerQty(2);
    setCallerRate(dRates.defaultCallerRate || 450);
    setWeldingQty(4);
    setWeldingRate(dRates.defaultWeldingRate || 250);
    setMealsType('fixed');
    setMealsCharge(dRates.defaultMealsCharge || 1500);
    setMealsQty(1);
    setMealsRate(1500);
    setTransportType('fixed');
    setTransportCharge(dRates.defaultTransportCharge || 2500);
    setTransportQty(1);
    setTransportRate(2500);
    setOtherCharges([
      { id: 'item-1', description: 'Bore Cap with Lock', amount: 800 },
    ]);
    setReboreFlushingFeet(0);
    setReboreFlushingRate(75);
    setOwnerCasingChoice('none');
    setOwnerMsCasingQty(0);
    setOwnerMsCasingRate(0);
    setOwnerMsCasingAmount(0);
    setOwnerPvcCasingQty(0);
    setOwnerPvcCasingRate(100);
    setOwnerPvcCasingAmount(0);
    setOwnerWeldingEnabled(false);
    setOwnerWeldingQty(1);
    setOwnerWeldingRate(250);
    setOwnerWeldingAmount(0);
    setOwnerTransportEnabled(false);
    setOwnerTransportQty(1);
    setOwnerTransportRate(2500);
    setOwnerTransportAmount(0);
    setOwnerHoleRodEnabled(false);
    setOwnerHoleRodQty(1);
    setOwnerHoleRodRate(1000);
    setOwnerHoleRodAmount(0);
    setOwnerTimingEnabled(false);
    setOwnerTimingQty(1);
    setOwnerTimingRate(15000);
    setOwnerTimingAmount(0);
    setOwnerTimingRodEnabled(false);
    setOwnerTimingRodQty(1);
    setOwnerTimingRodRate(3000);
    setOwnerTimingRodAmount(0);
    setNotes('Standard 15 days payment terms after drilling completion.');
    setInternalRemarks('Rig performance verified. 100% depth logged.');
  };

  // Switching borewell / customer or selecting new customer
  const handleBorewellChange = (borewellId: string) => {
    if (!borewellId) {
      resetToNewCustomer();
      return;
    }

    const bw = borewells.find(b => b.id === borewellId);
    if (!bw) return;

    setSelectedBorewellId(bw.id);
    const cust = customers.find(c => c.id === bw.customerId);
    setCustomerNameInput(cust?.name || bw.customerName || '');
    setCustomerPhoneInput(cust?.phone || '');
    setCustomerAddressInput(
      cust ? `${cust.village}, ${cust.taluk || cust.city}` : bw.location || ''
    );
    setRockTypeInput(bw.rockType || '');
    setTotalDepth(bw.totalDepth);
    if (bw.rateConfig) {
      setRateConfig(bw.rateConfig);
      setCasingRate(bw.rateConfig.defaultCasingRate);
      setCallerRate(bw.rateConfig.defaultCallerRate);
      setWeldingRate(bw.rateConfig.defaultWeldingRate);
      setMealsCharge(bw.rateConfig.defaultMealsCharge);
      setTransportCharge(bw.rateConfig.defaultTransportCharge);
    }

    // Auto-load flushing depth if this borewell already had a Re-Borewell bill
    const existingReboreBill = repository.getBillsByBorewellId(bw.id).find(b => b.billType === 'REBORE' || b.billType === 'OWNER_REBORE');
    if (existingReboreBill) {
      const existingFlush = existingReboreBill.calculation?.otherCharges?.find(c => /flush|old\s*bore/i.test(c.description));
      if (existingFlush) {
        const matchF = existingFlush.description.match(/(\d+)\s*(?:ft|feet)?/i);
        if (matchF) setReboreFlushingFeet(Number(matchF[1]));
        const matchR = existingFlush.description.match(/@\s*₹?\s*(\d+)/i);
        if (matchR) setReboreFlushingRate(Number(matchR[1]));
      } else if (existingReboreBill.calculation?.slabRows?.[0]?.fromFeet) {
        setReboreFlushingFeet(existingReboreBill.calculation.slabRows[0].fromFeet);
      }
    }
  };

  // Synchronize when modal opens or initial props change
  useEffect(() => {
    if (!isOpen) return;

    if (initialBill) {
      setSelectedBorewellId(initialBill.borewellId);
      setBillType(initialBill.billType);
      setBillDate(initialBill.billDate);
      setCustomerNameInput(initialBill.customerName);
      setCustomerPhoneInput(initialBill.customerPhone);
      setCustomerAddressInput(initialBill.customerAddress);
      setRockTypeInput(initialBill.rockType);
      setManagerNameInput(initialBill.managerName || currentUser.name);
      setTotalDepth(initialBill.totalDepth);
      if (initialBill.calculation) {
      const existingBw = borewells.find(b => b.id === initialBill.borewellId);
      if (existingBw?.rateConfig) setRateConfig(existingBw.rateConfig);
        setCasingQty(initialBill.calculation.casingQty ?? 80);
        setCasingRate(initialBill.calculation.casingRate ?? 380);
        setCallerQty(initialBill.calculation.callerQty ?? 2);
        setCallerRate(initialBill.calculation.callerRate ?? 450);
        setWeldingQty(initialBill.calculation.weldingQty ?? 4);
        setWeldingRate(initialBill.calculation.weldingRate ?? 250);
        setMealsType(initialBill.calculation.mealsType || 'fixed');
        setMealsCharge(initialBill.calculation.mealsCharge ?? 1500);
        if (initialBill.calculation.mealsQty) setMealsQty(initialBill.calculation.mealsQty);
        if (initialBill.calculation.mealsRate) setMealsRate(initialBill.calculation.mealsRate);
        setTransportType(initialBill.calculation.transportType || 'fixed');
        setTransportCharge(initialBill.calculation.transportCharge ?? 2500);
        if (initialBill.calculation.transportQty) setTransportQty(initialBill.calculation.transportQty);
        if (initialBill.calculation.transportRate) setTransportRate(initialBill.calculation.transportRate);
        if (initialBill.calculation.otherCharges) setOtherCharges(initialBill.calculation.otherCharges);
        const existingFlush = initialBill.calculation.otherCharges?.find(c => /flush|old\s*bore/i.test(c.description));
        if (existingFlush) {
          const matchF = existingFlush.description.match(/(\d+)\s*(?:ft|feet)?/i);
          if (matchF) setReboreFlushingFeet(Number(matchF[1]));
          const matchR = existingFlush.description.match(/@\s*₹?\s*(\d+)/i);
          if (matchR) setReboreFlushingRate(Number(matchR[1]));
          else if (matchF && Number(matchF[1]) > 0) setReboreFlushingRate(Math.round(existingFlush.amount / Number(matchF[1])));
        } else if (initialBill.calculation?.slabRows?.[0]?.fromFeet) {
          setReboreFlushingFeet(initialBill.calculation.slabRows[0].fromFeet);
          setReboreFlushingRate(75);
        } else {
          setReboreFlushingFeet(0);
          setReboreFlushingRate(75);
        }

        // Restore Owner Bill Charges if editing an existing OWNER or OWNER_REBORE bill
        if (initialBill.billType === 'OWNER' || initialBill.billType === 'OWNER_REBORE') {
          const calc = initialBill.calculation;
          const msAmt = calc.casingAmount || 0;
          const msQty = calc.casingQty || 0;
          const msRate = calc.casingRate || 0;
          setOwnerMsCasingQty(msQty);
          setOwnerMsCasingRate(msRate);
          setOwnerMsCasingAmount(msAmt);

          const pvcItem = calc.otherCharges?.find(c => /pvc\s*casing/i.test(c.description) || c.id === 'owner-pvc-casing');
          let pvcAmt = 0;
          if (pvcItem) {
            pvcAmt = pvcItem.amount || 0;
            const matchQ = pvcItem.description.match(/\(([\d.]+)\s*ft/i);
            if (matchQ) setOwnerPvcCasingQty(Number(matchQ[1]));
            const matchR = pvcItem.description.match(/@\s*₹?([\d.]+)/i);
            if (matchR) setOwnerPvcCasingRate(Number(matchR[1]));
            setOwnerPvcCasingAmount(pvcAmt);
          }

          if (msAmt > 0 && pvcAmt > 0) {
            setOwnerCasingChoice('both');
          } else if (msAmt > 0) {
            setOwnerCasingChoice('ms');
          } else if (pvcAmt > 0) {
            setOwnerCasingChoice('pvc');
          } else {
            setOwnerCasingChoice('none');
          }

          if (calc.weldingAmount > 0) {
            setOwnerWeldingEnabled(true);
            setOwnerWeldingQty(calc.weldingQty || 1);
            setOwnerWeldingRate(calc.weldingRate || 250);
            setOwnerWeldingAmount(calc.weldingAmount);
          } else {
            setOwnerWeldingEnabled(false);
            setOwnerWeldingAmount(0);
          }

          if (calc.transportCharge > 0) {
            setOwnerTransportEnabled(true);
            setOwnerTransportQty(calc.transportQty || 1);
            setOwnerTransportRate(calc.transportRate || calc.transportCharge);
            setOwnerTransportAmount(calc.transportCharge);
          } else {
            setOwnerTransportEnabled(false);
            setOwnerTransportAmount(0);
          }

          const holeRodItem = calc.otherCharges?.find(c => /hole\s*[-–]\s*rod/i.test(c.description) || c.id === 'owner-hole-rod');
          if (holeRodItem) {
            setOwnerHoleRodEnabled(true);
            const matchQ = holeRodItem.description.match(/\(([\d.]+)\s*rod/i);
            if (matchQ) setOwnerHoleRodQty(Number(matchQ[1]));
            const matchR = holeRodItem.description.match(/@\s*₹?([\d.]+)/i);
            if (matchR) setOwnerHoleRodRate(Number(matchR[1]));
            setOwnerHoleRodAmount(holeRodItem.amount || 0);
          } else {
            setOwnerHoleRodEnabled(false);
            setOwnerHoleRodAmount(0);
          }

          const timingItem = calc.otherCharges?.find(c => /^timing\s*\(/i.test(c.description) || c.id === 'owner-timing');
          if (timingItem) {
            setOwnerTimingEnabled(true);
            const matchQ = timingItem.description.match(/\(([\d.]+)\s*hr/i);
            if (matchQ) setOwnerTimingQty(Number(matchQ[1]));
            const matchR = timingItem.description.match(/@\s*₹?([\d.]+)/i);
            if (matchR) setOwnerTimingRate(Number(matchR[1]));
            setOwnerTimingAmount(timingItem.amount || 0);
          } else {
            setOwnerTimingEnabled(false);
            setOwnerTimingAmount(0);
          }

          const timingRodItem = calc.otherCharges?.find(c => /timing\s*rod/i.test(c.description) || c.id === 'owner-timing-rod');
          if (timingRodItem) {
            setOwnerTimingRodEnabled(true);
            const matchQ = timingRodItem.description.match(/\(([\d.]+)\s*rod/i);
            if (matchQ) setOwnerTimingRodQty(Number(matchQ[1]));
            const matchR = timingRodItem.description.match(/@\s*₹?([\d.]+)/i);
            if (matchR) setOwnerTimingRodRate(Number(matchR[1]));
            setOwnerTimingRodAmount(timingRodItem.amount || 0);
          } else {
            setOwnerTimingRodEnabled(false);
            setOwnerTimingRodAmount(0);
          }
        }
      }
      setNotes(initialBill.notes || 'Standard 15 days payment terms after drilling completion.');
      setInternalRemarks(initialBill.internalRemarks || 'Rig performance verified. 100% depth logged.');
    } else if (initialBorewell) {
      handleBorewellChange(initialBorewell.id);
      setBillType(initialBillType);
    } else {
      // New Customer / New Bill: reset to blank customer and zero payment allocation
      resetToNewCustomer();
      setBillType(initialBillType);
    }
  }, [isOpen, initialBorewell?.id, initialBill?.id, initialBillType]);

  // Calculate prior payments made for this borewell/bill
  // CRITICAL: A new customer / new bill MUST NEVER inherit another customer's payment!
  // Owner bills (OWNER and OWNER_REBORE) record internal expenses; customer advance/payments must NOT be deducted
  const totalPaid = useMemo(() => {
    if (!selectedBorewellId) {
      return 0;
    }
    if (billType === 'OWNER' || billType === 'OWNER_REBORE') {
      return 0;
    }
    const payments = repository.getPaymentsByBorewellId(selectedBorewellId);
    return payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  }, [selectedBorewellId, billType]);

  // Validate slabs
  const slabsError = validateSlabsContinuity(rateConfig.slabs);

  // Bill type flags
  const isOwnerBill = billType === 'OWNER' || billType === 'OWNER_REBORE';
  const isReboreBill = billType === 'REBORE' || billType === 'OWNER_REBORE';
  const isCasingAndChargesAllowed = billType === 'CUSTOMER' || billType === 'REBORE';

  // Dedicated dynamic otherCharges handling for Customer REBORE bills (Flushing – Old Bore)
  const effectiveOtherCharges = useMemo(() => {
    const nonFlushing = otherCharges.filter(c => !/flush|old\s*bore/i.test(c.description) && c.id !== 'charge-rebore-flushing');
    if (billType === 'REBORE' && reboreFlushingFeet > 0 && reboreFlushingRate > 0) {
      return [
        {
          id: 'charge-rebore-flushing',
          description: `Flushing – Old Bore (${reboreFlushingFeet} ft @ ₹${reboreFlushingRate})`,
          amount: reboreFlushingFeet * reboreFlushingRate,
        },
        ...nonFlushing,
      ];
    }
    return nonFlushing;
  }, [billType, reboreFlushingFeet, reboreFlushingRate, otherCharges]);

  // Dedicated dynamic otherCharges list for OWNER bills (OWNER & OWNER_REBORE)
  const ownerOtherChargesList = useMemo(() => {
    if (!isOwnerBill) return [];
    const list: OtherChargeItem[] = [];

    // PVC Casing (if chosen and has amount > 0)
    if ((ownerCasingChoice === 'pvc' || ownerCasingChoice === 'both') && ownerPvcCasingAmount > 0) {
      list.push({
        id: 'owner-pvc-casing',
        description: `PVC Casing (${ownerPvcCasingQty} ft @ ₹${ownerPvcCasingRate})`,
        amount: ownerPvcCasingAmount,
      });
    }

    // Hole - Rod
    if (ownerHoleRodEnabled && ownerHoleRodAmount > 0) {
      list.push({
        id: 'owner-hole-rod',
        description: `Hole – Rod (${ownerHoleRodQty} rod @ ₹${ownerHoleRodRate})`,
        amount: ownerHoleRodAmount,
      });
    }

    // Timing
    if (ownerTimingEnabled && ownerTimingAmount > 0) {
      list.push({
        id: 'owner-timing',
        description: `Timing (${ownerTimingQty} hr @ ₹${ownerTimingRate})`,
        amount: ownerTimingAmount,
      });
    }

    // Timing Rod
    if (ownerTimingRodEnabled && ownerTimingRodAmount > 0) {
      list.push({
        id: 'owner-timing-rod',
        description: `Timing Rod (${ownerTimingRodQty} rod @ ₹${ownerTimingRodRate})`,
        amount: ownerTimingRodAmount,
      });
    }

    // Any other custom charges added by user (excluding special owner IDs)
    const customExtras = otherCharges.filter(c =>
      !/pvc\s*casing|hole\s*[-–]\s*rod|^timing\s*\(|timing\s*rod|charge-rebore-flushing/i.test(c.description) &&
      !['owner-pvc-casing', 'owner-hole-rod', 'owner-timing', 'owner-timing-rod', 'charge-rebore-flushing'].includes(c.id)
    );
    list.push(...customExtras);

    return list;
  }, [
    isOwnerBill,
    ownerCasingChoice,
    ownerPvcCasingQty,
    ownerPvcCasingRate,
    ownerPvcCasingAmount,
    ownerHoleRodEnabled,
    ownerHoleRodQty,
    ownerHoleRodRate,
    ownerHoleRodAmount,
    ownerTimingEnabled,
    ownerTimingQty,
    ownerTimingRate,
    ownerTimingAmount,
    ownerTimingRodEnabled,
    ownerTimingRodQty,
    ownerTimingRodRate,
    ownerTimingRodAmount,
    otherCharges,
  ]);

  const isMsCasingActiveOnOwner = isOwnerBill && (ownerCasingChoice === 'ms' || ownerCasingChoice === 'both');
  const isWeldingActiveOnOwner = isOwnerBill && ownerWeldingEnabled;
  const isTransportActiveOnOwner = isOwnerBill && ownerTransportEnabled;

  const calculation = calculateDepthCharges({
    totalDepth: Number(totalDepth) || 0,
    startDepth: isReboreBill ? (Number(reboreFlushingFeet) || 0) : 0,
    splitOpenEndedSlabs: isReboreBill,
    rateConfig,
    casingQty: isOwnerBill
      ? (isMsCasingActiveOnOwner ? Number(ownerMsCasingQty) || 0 : 0)
      : (isCasingAndChargesAllowed ? Number(casingQty) || 0 : 0),
    casingRate: isOwnerBill
      ? (isMsCasingActiveOnOwner ? Number(ownerMsCasingRate) || 0 : 0)
      : (Number(casingRate) || 0),
    casingAmount: isOwnerBill
      ? (isMsCasingActiveOnOwner ? Number(ownerMsCasingAmount) || 0 : 0)
      : undefined,
    callerQty: isOwnerBill ? 0 : (isCasingAndChargesAllowed ? Number(callerQty) || 0 : 0),
    callerRate: Number(callerRate) || 0,
    weldingQty: isOwnerBill
      ? (isWeldingActiveOnOwner ? Number(ownerWeldingQty) || 0 : 0)
      : (isCasingAndChargesAllowed ? Number(weldingQty) || 0 : 0),
    weldingRate: isOwnerBill
      ? (isWeldingActiveOnOwner ? Number(ownerWeldingRate) || 0 : 0)
      : (Number(weldingRate) || 0),
    weldingAmount: isOwnerBill
      ? (isWeldingActiveOnOwner ? Number(ownerWeldingAmount) || 0 : 0)
      : undefined,
    mealsCharge: isOwnerBill ? 0 : (isCasingAndChargesAllowed ? Number(mealsCharge) || 0 : 0),
    mealsType,
    mealsQty: Number(mealsQty) || 1,
    mealsRate: Number(mealsRate) || 0,
    transportCharge: isOwnerBill
      ? (isTransportActiveOnOwner ? Number(ownerTransportAmount) || 0 : 0)
      : (isCasingAndChargesAllowed ? Number(transportCharge) || 0 : 0),
    transportType,
    transportQty: isOwnerBill ? (isTransportActiveOnOwner ? Number(ownerTransportQty) || 1 : 0) : (Number(transportQty) || 1),
    transportRate: isOwnerBill ? (isTransportActiveOnOwner ? Number(ownerTransportRate) || 0 : 0) : (Number(transportRate) || 0),
    otherCharges: isOwnerBill ? ownerOtherChargesList : (isCasingAndChargesAllowed ? effectiveOtherCharges : []),
  });

  const pendingBalance = Math.max(0, calculation.grandTotal - totalPaid);

  const handleAddOtherCharge = () => {
    setOtherCharges([
      ...otherCharges,
      { id: `item-${Date.now()}`, description: '', amount: 0 },
    ]);
  };

  const handleRemoveOtherCharge = (id: string) => {
    setOtherCharges(otherCharges.filter(c => c.id !== id));
  };

  const handleUpdateOtherCharge = (id: string, field: 'description' | 'amount', value: any) => {
    setOtherCharges(
      otherCharges.map(item => {
        if (item.id === id) {
          return { ...item, [field]: field === 'amount' ? Number(value) || 0 : value };
        }
        return item;
      })
    );
  };

  const handleSaveBill = () => {
    if (slabsError) {
      alert(`Cannot generate bill: ${slabsError}`);
      return;
    }

    let finalBorewellId = selectedBorewell?.id;
    let finalBorewellCode = selectedBorewell?.borewellCode;
    let finalCustomerId = selectedCustomer?.id || selectedBorewell?.customerId;
    let finalLocation = selectedBorewell?.location || customerAddressInput.trim() || 'Site Location';
    let finalDriller = selectedBorewell?.drillerName || 'Manjunath Swamy';
    let finalMachine = selectedBorewell?.machineDetails || 'Rig-104 Ashok Leyland 6x4';

    // If no existing borewell is associated (New Customer / New Bill):
    if (!finalBorewellId) {
      // 1. Create or find customer
      const dup = customerPhoneInput ? repository.findDuplicateCustomer(customerPhoneInput, customerNameInput) : null;
      if (dup) {
        finalCustomerId = dup.id;
      } else {
        const newCustomer = repository.saveCustomer({
          id: `cust-${Date.now()}`,
          customerCode: '',
          name: customerNameInput.trim() || 'New Customer',
          phone: customerPhoneInput.trim() || '',
          village: customerAddressInput.trim() || 'Chitradurga',
          city: 'Chitradurga',
          taluk: 'Chitradurga',
          district: 'Chitradurga',
          fullAddress: customerAddressInput.trim() || 'Chitradurga',
          createdDate: billDate,
          createdBy: currentUser.name,
        }, currentUser.name);
        finalCustomerId = newCustomer.id;
      }

      // 2. Create new borewell project with no prior payments
      const newBw = repository.saveBorewell({
        id: `bw-${Date.now()}`,
        borewellCode: '',
        customerId: finalCustomerId,
        customerName: customerNameInput.trim() || 'New Customer',
        drillingDate: billDate,
        location: customerAddressInput.trim() || 'Site Location',
        totalDepth: Number(totalDepth) || 0,
        rockType: rockTypeInput.trim() || 'Granite',
        drillerName: finalDriller,
        machineDetails: finalMachine,
        status: 'Completed',
        rateConfig,
        createdDate: billDate,
        createdBy: currentUser.name,
      }, currentUser.name);

      finalBorewellId = newBw.id;
      finalBorewellCode = newBw.borewellCode;
      finalLocation = newBw.location;
    } else if (selectedBorewell && selectedBorewell.totalDepth !== totalDepth) {
      selectedBorewell.totalDepth = totalDepth;
      selectedBorewell.rateConfig = rateConfig;
      repository.saveBorewell(selectedBorewell, currentUser.name);
    }

    const newBill: Bill = {
      id: initialBill?.id || `bill-${Date.now()}`,
      billNumber: initialBill?.billNumber || '',
      billType,
      borewellId: finalBorewellId,
      borewellCode: finalBorewellCode || 'BW-NEW',
      customerId: finalCustomerId || '',
      customerName: customerNameInput.trim() || selectedCustomer?.name || 'Customer',
      customerPhone: customerPhoneInput.trim() || selectedCustomer?.phone || '',
      customerAddress: customerAddressInput.trim() || (selectedCustomer ? `${selectedCustomer.village}, ${selectedCustomer.taluk || selectedCustomer.city}` : finalLocation),
      drillingLocation: finalLocation,
      rockType: rockTypeInput.trim() || selectedBorewell?.rockType || 'Granite',
      drillerName: finalDriller,
      machineDetails: finalMachine,
      billDate,
      totalDepth: Number(totalDepth) || 0,
      calculation,
      grandTotal: calculation.grandTotal,
      amountReceived: isOwnerBill ? 0 : totalPaid,
      pendingBalance: isOwnerBill ? calculation.grandTotal : pendingBalance,
      status: isOwnerBill ? 'Paid' : (pendingBalance <= 0 ? 'Paid' : (totalPaid > 0 ? 'Partial' : 'Unpaid')),
      version: initialBill ? (initialBill.version || 1) + 1 : 1,
      notes: !isOwnerBill ? notes : undefined,
      internalRemarks: isOwnerBill ? (isReboreBill && reboreFlushingFeet > 0 ? `Flushing: ${reboreFlushingFeet} ft. ${internalRemarks}` : internalRemarks) : undefined,
      managerName: managerNameInput.trim() || currentUser.name,
      createdBy: initialBill?.createdBy || currentUser.name,
      createdDate: initialBill?.createdDate || new Date().toISOString().split('T')[0],
      revisions: initialBill?.revisions || [],
    };

    const saved = repository.saveBill(newBill, currentUser.name);
    onBillCreated(saved);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 md:p-6 overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl my-auto flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="bg-[#121927] text-white px-6 py-4 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/30 text-blue-400 flex items-center justify-center border border-blue-500/30">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base md:text-lg font-black tracking-tight text-white">Generate Borewell Bill &amp; Statement</h2>
              <p className="text-xs text-slate-400 font-medium">Sri Balaji Borewells Automated Depth-Wise Billing Engine</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body (Scrollable) */}
        <div className="p-6 overflow-y-auto divide-y divide-slate-100 space-y-6">
          {/* Bill Type & Target Borewell Selection */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            {/* Bill Type Selector */}
            <div className="md:col-span-4">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                BILL TYPE
              </label>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setBillType('CUSTOMER')}
                  className={`p-2.5 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${
                    billType === 'CUSTOMER'
                      ? 'border-blue-600 bg-white ring-2 ring-blue-500 shadow-sm'
                      : 'border-slate-300 bg-white hover:bg-slate-50'
                  }`}
                >
                  <span className="text-xs font-bold text-blue-900">Customer Bill</span>
                  <span className="text-[10px] text-slate-500 mt-1 leading-tight">Tax invoice with casing &amp; charges</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBillType('REBORE')}
                  className={`p-2.5 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${
                    billType === 'REBORE'
                      ? 'border-emerald-600 bg-white ring-2 ring-emerald-500 shadow-sm'
                      : 'border-slate-300 bg-white hover:bg-slate-50'
                  }`}
                >
                  <span className="text-xs font-bold text-emerald-900">Customer Re-Bore</span>
                  <span className="text-[10px] text-slate-500 mt-1 leading-tight">Customer flushing &amp; deepening</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!canGenerateOwnerBill) {
                      alert('Only Owner or Manager is authorized to generate Owner Bills.');
                      return;
                    }
                    setBillType('OWNER_REBORE');
                  }}
                  className={`p-2.5 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${
                    billType === 'OWNER_REBORE'
                      ? 'border-amber-600 bg-white ring-2 ring-amber-500 shadow-sm'
                      : 'border-slate-300 bg-white hover:bg-slate-50'
                  }`}
                >
                  <span className="text-xs font-bold text-amber-900">Owner Re-Bore</span>
                  <span className="text-[10px] text-slate-500 mt-1 leading-tight">Internal re-bore drilling &amp; expenses</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!canGenerateOwnerBill) {
                      alert('Only Owner or Manager is authorized to generate Owner Bills.');
                      return;
                    }
                    setBillType('OWNER');
                  }}
                  className={`p-2.5 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${
                    billType === 'OWNER'
                      ? 'border-purple-600 bg-white ring-2 ring-purple-500 shadow-sm'
                      : 'border-slate-300 bg-white hover:bg-slate-50'
                  }`}
                >
                  <span className="text-xs font-bold text-purple-900">Owner Bill</span>
                  <span className="text-[10px] text-slate-500 mt-1 leading-tight">Internal owner drilling statement</span>
                </button>
              </div>
            </div>

            {/* Customer Details */}
            <div className="md:col-span-4">
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  CUSTOMER DETAILS
                </label>
                <button
                  type="button"
                  onClick={resetToNewCustomer}
                  className="text-[11px] text-blue-600 hover:text-blue-800 font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  title="Reset form for a new customer (clears payments to ₹0)"
                >
                  <Plus className="w-3 h-3" /> New Customer
                </button>
              </div>

              {/* Target Project / Customer Selection Dropdown */}
              <div className="mb-2">
                <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1">
                  Target Customer &amp; Borewell
                </label>
                <select
                  value={selectedBorewellId}
                  onChange={(e) => handleBorewellChange(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">+ New Customer / New Bill (₹0 Allocated)</option>
                  {borewells.map(b => (
                    <option key={b.id} value={b.id}>
                      {b.borewellCode} – {b.customerName} ({b.location})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <input
                  type="text"
                  value={customerNameInput}
                  onChange={(e) => setCustomerNameInput(e.target.value)}
                  placeholder="Customer name"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="tel"
                    value={customerPhoneInput}
                    onChange={(e) => setCustomerPhoneInput(e.target.value)}
                    placeholder="Phone"
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <input
                    type="text"
                    value={customerAddressInput}
                    onChange={(e) => setCustomerAddressInput(e.target.value)}
                    placeholder="Address"
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label htmlFor="bill-rock-type" className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Rock / Strata Type
                  </label>
                  <input
                    id="bill-rock-type"
                    type="text"
                    value={rockTypeInput}
                    onChange={(e) => setRockTypeInput(e.target.value)}
                    placeholder="Enter rock type"
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {selectedBorewell ? (
                  <>
                    Borewell: <span className="font-semibold text-slate-700">{selectedBorewell.borewellCode}</span> • {selectedBorewell.location}
                  </>
                ) : (
                  <span className="font-semibold text-blue-700">New Borewell Project • Independent Bill (No Payments Allocated)</span>
                )}
              </div>
            </div>

            {/* Bill Date & Depth */}
            <div className="md:col-span-4">
              {isReboreBill ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      BILL DATE
                    </label>
                    <input
                      type="date"
                      value={billDate}
                      onChange={(e) => setBillDate(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-blue-900 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                      <span>FLUSHING (FT)</span>
                      <span className="text-[10px] text-blue-600 font-semibold lowercase">old bore</span>
                    </label>
                    <input
                      type="number"
                      value={reboreFlushingFeet === 0 ? '' : reboreFlushingFeet}
                      onChange={(e) => setReboreFlushingFeet(Math.max(0, Number(e.target.value)))}
                      className="w-full bg-blue-50/70 border border-blue-400 rounded-lg px-2.5 py-2 text-sm font-bold text-blue-950 font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="e.g. 640"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center justify-between">
                      <span>FINAL DEPTH (FT)</span>
                      <span className="text-[10px] text-emerald-600 font-semibold lowercase">
                        +{Math.max(0, totalDepth - reboreFlushingFeet)} ft drill
                      </span>
                    </label>
                    <input
                      type="number"
                      value={totalDepth}
                      onChange={(e) => setTotalDepth(Math.max(0, Number(e.target.value)))}
                      className="w-full bg-blue-50/50 border border-blue-400 rounded-lg px-2.5 py-2 text-sm font-bold text-blue-950 font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="e.g. 900"
                    />
                  </div>
                  <div className="sm:col-span-3 mt-1">
                    <label htmlFor="bill-manager-name" className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-700">
                      MANAGER NAME
                    </label>
                    <input
                      id="bill-manager-name"
                      type="text"
                      value={managerNameInput}
                      onChange={(e) => setManagerNameInput(e.target.value)}
                      placeholder="Manager name"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      BILL DATE
                    </label>
                    <input
                      type="date"
                      value={billDate}
                      onChange={(e) => setBillDate(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      TOTAL DEPTH (FT)
                    </label>
                    <input
                      type="number"
                      value={totalDepth}
                      onChange={(e) => setTotalDepth(Math.max(0, Number(e.target.value)))}
                      className="w-full bg-blue-50/50 border border-blue-400 rounded-lg px-3 py-2 text-sm font-bold text-blue-950 font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="e.g. 805"
                    />
                  </div>
                  <div className="col-span-2">
                    <label htmlFor="bill-manager-name" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-700">
                      MANAGER NAME
                    </label>
                    <input
                      id="bill-manager-name"
                      type="text"
                      value={managerNameInput}
                      onChange={(e) => setManagerNameInput(e.target.value)}
                      placeholder="Manager name"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Depth Slabs Calculation Preview (The Core Automated Feature) */}
          <div className="pt-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-600" />
                  {isReboreBill && reboreFlushingFeet > 0
                    ? `Depth-Wise Drilling Slab Calculation (${reboreFlushingFeet}–${totalDepth} ft: ${Math.max(0, totalDepth - reboreFlushingFeet)} Feet Drilled)`
                    : `Depth-Wise Drilling Slab Calculation (${totalDepth} Feet)`}
                </h3>
                <p className="text-xs text-slate-500">
                  Calculated automatically using immutable borewell rate snapshot
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRateEditor(!showRateEditor)}
                className="text-xs text-blue-600 hover:text-blue-800 font-semibold underline cursor-pointer"
              >
                {showRateEditor ? 'Hide Rate Slabs Editor' : 'Edit Rate Slabs'}
              </button>
            </div>

            {slabsError && (
              <div className="p-3 mb-3 bg-red-50 border border-red-300 rounded-lg text-xs text-red-700 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{slabsError}</span>
              </div>
            )}

            {/* Editable Slabs Table (If toggled) */}
            {showRateEditor && (
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-300 mb-4 animate-in fade-in">
                <div className="text-xs font-bold text-slate-700 uppercase mb-2">
                  Edit Slabs for this Bill
                </div>
                <div className="space-y-2">
                  {rateConfig.slabs.map((slab, idx) => (
                    <div key={slab.id} className="flex items-center gap-2 text-xs">
                      <span className="font-mono text-slate-500 w-6">{idx + 1}.</span>
                      <span className="font-semibold text-slate-700">From (ft):</span>
                      <input
                        type="number"
                        value={slab.fromFeet}
                        onChange={(e) => {
                          const updated = [...rateConfig.slabs];
                          updated[idx].fromFeet = Number(e.target.value);
                          setRateConfig({ ...rateConfig, slabs: updated });
                        }}
                        className="w-20 bg-white border border-slate-300 rounded px-2 py-1 text-center font-mono"
                      />
                      <span className="font-semibold text-slate-700">To (ft):</span>
                      <input
                        type="number"
                        value={slab.toFeet}
                        onChange={(e) => {
                          const updated = [...rateConfig.slabs];
                          updated[idx].toFeet = Number(e.target.value);
                          setRateConfig({ ...rateConfig, slabs: updated });
                        }}
                        className="w-20 bg-white border border-slate-300 rounded px-2 py-1 text-center font-mono"
                      />
                      <span className="font-semibold text-slate-700">Rate (₹/ft):</span>
                      <input
                        type="number"
                        value={slab.ratePerFoot}
                        onChange={(e) => {
                          const updated = [...rateConfig.slabs];
                          updated[idx].ratePerFoot = Number(e.target.value);
                          setRateConfig({ ...rateConfig, slabs: updated });
                        }}
                        className="w-24 bg-white border border-slate-300 rounded px-2 py-1 text-center font-mono font-bold text-blue-700"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const updated = rateConfig.slabs.filter((_, i) => i !== idx);
                          setRateConfig({ ...rateConfig, slabs: updated });
                        }}
                        className="p-1 text-red-500 hover:text-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const last = rateConfig.slabs[rateConfig.slabs.length - 1];
                      const newStart = last ? last.toFeet : 0;
                      const newSlab = {
                        id: `slab-${Date.now()}`,
                        fromFeet: newStart,
                        toFeet: newStart + 100,
                        ratePerFoot: (last?.ratePerFoot || 200) + 20,
                      };
                      setRateConfig({ ...rateConfig, slabs: [...rateConfig.slabs, newSlab] });
                    }}
                    className="mt-2 text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Slabs Row
                  </button>
                </div>
              </div>
            )}

            {/* Calculated Slab Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <th className="p-2.5">Depth Slab</th>
                    <th className="p-2.5 text-right">Feet Drilled</th>
                    <th className="p-2.5 text-right">Rate / Foot</th>
                    <th className="p-2.5 text-right">Drilling Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {calculation.slabRows.map((row, idx) => (
                    <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                      <td className="p-2.5 font-medium text-slate-800">
                        {row.fromFeet} ft – {row.toFeet} ft
                      </td>
                      <td className="p-2.5 text-right font-mono text-slate-700">
                        {row.feetInSlab} ft
                      </td>
                      <td className="p-2.5 text-right font-mono text-slate-700">
                        ₹{row.ratePerFoot}
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                        {formatINR(row.amount)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-blue-50/60 font-bold border-t border-slate-300">
                    <td colSpan={3} className="p-2.5 text-right text-blue-950">
                      {isReboreBill && reboreFlushingFeet > 0
                        ? `Total Drilling Depth Charges (${Math.max(0, totalDepth - reboreFlushingFeet)} ft drilled: ${reboreFlushingFeet}–${totalDepth} ft):`
                        : `Total Drilling Depth Charges (${totalDepth} ft):`}
                    </td>
                    <td className="p-2.5 text-right font-mono text-blue-950 text-sm">
                      {formatINR(calculation.drillingSubtotal)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Additional Charges (Casing, Caller, Welding, Meals, Transport, Extras) */}
          {(billType === 'CUSTOMER' || billType === 'REBORE') && (
            <div className="pt-4">
              <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-600" />
                Additional Materials &amp; Field Charges ({billType === 'REBORE' ? 'Reborewell Bill' : 'Customer Bill'})
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                {/* Flushing – Old Bore (Dedicated for REBORE bills) */}
                {billType === 'REBORE' && (
                  <div className="bg-blue-50/70 p-3 rounded-lg border border-blue-200 shadow-sm">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-blue-950">Flushing – Old Bore</span>
                      <span className="text-[10px] font-bold uppercase text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded">Re-Bore</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <input
                        type="number"
                        value={reboreFlushingFeet === 0 ? '' : reboreFlushingFeet}
                        onChange={(e) => setReboreFlushingFeet(Math.max(0, Number(e.target.value)))}
                        className="w-20 bg-white border border-blue-300 rounded p-1.5 font-mono text-center font-semibold"
                        placeholder="Feet (ft)"
                      />
                      <span className="text-slate-600">ft @ ₹</span>
                      <input
                        type="number"
                        value={reboreFlushingRate === 0 ? '' : reboreFlushingRate}
                        onChange={(e) => setReboreFlushingRate(Math.max(0, Number(e.target.value)))}
                        className="w-16 bg-white border border-blue-300 rounded p-1.5 font-mono text-center font-semibold"
                        placeholder="Rate"
                      />
                    </div>
                    <div className="mt-2 text-right font-mono font-bold text-xs text-blue-950">
                      = {formatINR(reboreFlushingFeet * reboreFlushingRate)}
                    </div>
                  </div>
                )}

                {/* MS Casing */}
                <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-sm">
                  <span className="text-xs font-bold text-slate-800 block mb-1">MS Heavy Casing Pipe</span>
                  <div className="flex items-center gap-2 text-xs">
                    <input
                      type="number"
                      value={casingQty}
                      onChange={(e) => setCasingQty(Math.max(0, Number(e.target.value)))}
                      className="w-16 bg-slate-50 border border-slate-300 rounded p-1.5 font-mono text-center"
                      placeholder="Qty (ft)"
                    />
                    <span className="text-slate-500">ft @ ₹</span>
                    <input
                      type="number"
                      value={casingRate}
                      onChange={(e) => setCasingRate(Math.max(0, Number(e.target.value)))}
                      className="w-16 bg-slate-50 border border-slate-300 rounded p-1.5 font-mono text-center"
                      placeholder="Rate"
                    />
                  </div>
                  <div className="mt-2 text-right font-mono font-bold text-xs text-slate-900">
                    = {formatINR(calculation.casingAmount)}
                  </div>
                </div>

                {/* Caller */}
                <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-sm">
                  <span className="text-xs font-bold text-slate-800 block mb-1">Caller Fitting</span>
                  <div className="flex items-center gap-2 text-xs">
                    <input
                      type="number"
                      value={callerQty}
                      onChange={(e) => setCallerQty(Math.max(0, Number(e.target.value)))}
                      className="w-16 bg-slate-50 border border-slate-300 rounded p-1.5 font-mono text-center"
                      placeholder="Qty"
                    />
                    <span className="text-slate-500">nos @ ₹</span>
                    <input
                      type="number"
                      value={callerRate}
                      onChange={(e) => setCallerRate(Math.max(0, Number(e.target.value)))}
                      className="w-16 bg-slate-50 border border-slate-300 rounded p-1.5 font-mono text-center"
                      placeholder="Rate"
                    />
                  </div>
                  <div className="mt-2 text-right font-mono font-bold text-xs text-slate-900">
                    = {formatINR(calculation.callerAmount)}
                  </div>
                </div>

                {/* Welding */}
                <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-sm">
                  <span className="text-xs font-bold text-slate-800 block mb-1">Joint Welding Charges</span>
                  <div className="flex items-center gap-2 text-xs">
                    <input
                      type="number"
                      value={weldingQty}
                      onChange={(e) => setWeldingQty(Math.max(0, Number(e.target.value)))}
                      className="w-16 bg-slate-50 border border-slate-300 rounded p-1.5 font-mono text-center"
                      placeholder="Qty"
                    />
                    <span className="text-slate-500">joints @ ₹</span>
                    <input
                      type="number"
                      value={weldingRate}
                      onChange={(e) => setWeldingRate(Math.max(0, Number(e.target.value)))}
                      className="w-16 bg-slate-50 border border-slate-300 rounded p-1.5 font-mono text-center"
                      placeholder="Rate"
                    />
                  </div>
                  <div className="mt-2 text-right font-mono font-bold text-xs text-slate-900">
                    = {formatINR(calculation.weldingAmount)}
                  </div>
                </div>

                {/* Meals */}
                <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-sm">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-slate-800">Crew Meals</span>
                    <select
                      value={mealsType}
                      onChange={(e) => setMealsType(e.target.value as any)}
                      className="text-[10px] bg-slate-100 rounded px-1.5 py-0.5"
                    >
                      <option value="fixed">Fixed</option>
                      <option value="calculated">Per Day</option>
                    </select>
                  </div>
                  {mealsType === 'fixed' ? (
                    <div className="flex items-center gap-2 text-xs">
                      <span>Fixed Amount: ₹</span>
                      <input
                        type="number"
                        value={mealsCharge}
                        onChange={(e) => setMealsCharge(Math.max(0, Number(e.target.value)))}
                        className="w-24 bg-slate-50 border border-slate-300 rounded p-1 font-mono text-right"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs">
                      <input
                        type="number"
                        value={mealsQty}
                        onChange={(e) => setMealsQty(Math.max(0, Number(e.target.value)))}
                        className="w-14 bg-slate-50 border border-slate-300 rounded p-1 font-mono text-center"
                        placeholder="Days"
                      />
                      <span>days @ ₹</span>
                      <input
                        type="number"
                        value={mealsRate}
                        onChange={(e) => setMealsRate(Math.max(0, Number(e.target.value)))}
                        className="w-20 bg-slate-50 border border-slate-300 rounded p-1 font-mono text-right"
                      />
                    </div>
                  )}
                  <div className="mt-2 text-right font-mono font-bold text-xs text-slate-900">
                    = {formatINR(calculation.mealsCharge)}
                  </div>
                </div>

                {/* Transport */}
                <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-sm">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-slate-800">Rig Transport</span>
                    <select
                      value={transportType}
                      onChange={(e) => setTransportType(e.target.value as any)}
                      className="text-[10px] bg-slate-100 rounded px-1.5 py-0.5"
                    >
                      <option value="fixed">Fixed</option>
                      <option value="calculated">Per Trip</option>
                    </select>
                  </div>
                  {transportType === 'fixed' ? (
                    <div className="flex items-center gap-2 text-xs">
                      <span>Fixed Amount: ₹</span>
                      <input
                        type="number"
                        value={transportCharge}
                        onChange={(e) => setTransportCharge(Math.max(0, Number(e.target.value)))}
                        className="w-24 bg-slate-50 border border-slate-300 rounded p-1 font-mono text-right"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs">
                      <input
                        type="number"
                        value={transportQty}
                        onChange={(e) => setTransportQty(Math.max(0, Number(e.target.value)))}
                        className="w-14 bg-slate-50 border border-slate-300 rounded p-1 font-mono text-center"
                        placeholder="Trips"
                      />
                      <span>trips @ ₹</span>
                      <input
                        type="number"
                        value={transportRate}
                        onChange={(e) => setTransportRate(Math.max(0, Number(e.target.value)))}
                        className="w-20 bg-slate-50 border border-slate-300 rounded p-1 font-mono text-right"
                      />
                    </div>
                  )}
                  <div className="mt-2 text-right font-mono font-bold text-xs text-slate-900">
                    = {formatINR(calculation.transportCharge)}
                  </div>
                </div>

                {/* Other Charges List */}
                <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-sm md:col-span-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-slate-800">Other Custom Charges</span>
                    <button
                      type="button"
                      onClick={handleAddOtherCharge}
                      className="text-[10px] text-blue-600 font-bold hover:underline flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" /> Add Item
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-28 overflow-y-auto pr-1">
                    {otherCharges.map(c => (
                      <div key={c.id} className="flex items-center gap-1.5 text-xs">
                        <input
                          type="text"
                          value={c.description}
                          placeholder="Charge description"
                          onChange={(e) => handleUpdateOtherCharge(c.id, 'description', e.target.value)}
                          className="flex-1 bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-xs"
                        />
                        <span className="text-slate-500">₹</span>
                        <input
                          type="number"
                          value={c.amount}
                          onChange={(e) => handleUpdateOtherCharge(c.id, 'amount', e.target.value)}
                          className="w-16 bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-xs font-mono text-right"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveOtherCharge(c.id)}
                          className="text-slate-400 hover:text-red-500"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Dedicated Additional Materials & Field Charges (OWNER BILL & OWNER RE-BORE) */}
          {isOwnerBill && (
            <div className="pt-4 border-t border-slate-200 mt-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-purple-600" />
                  Additional Materials &amp; Field Charges ({billType === 'OWNER_REBORE' ? 'Owner Re-Borewell Bill' : 'Owner Bill Only'})
                </h3>
                <span className="text-[11px] text-slate-500 italic">
                  Optional • All rates, quantities &amp; amounts fully editable
                </span>
              </div>

              {/* 1 & 2. Casing Selection Section (MS Heavy Casing Pipe OR PVC Casing) */}
              <div className="bg-purple-50/50 p-3.5 rounded-xl border border-purple-200 mb-4 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
                  <div>
                    <span className="text-xs font-bold text-purple-950 uppercase tracking-wide">
                      Casing Pipe Selection
                    </span>
                    <p className="text-[10px] text-purple-700">
                      Choose MS Heavy Casing OR PVC Casing (or Both if explicitly required)
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg bg-white p-1 border border-purple-200 text-xs shadow-inner">
                    <button
                      type="button"
                      onClick={() => handleOwnerCasingChoiceChange('none')}
                      className={`px-2.5 py-1 rounded font-bold transition-colors ${
                        ownerCasingChoice === 'none'
                          ? 'bg-purple-700 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      None (₹0)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOwnerCasingChoiceChange('ms')}
                      className={`px-2.5 py-1 rounded font-bold transition-colors ${
                        ownerCasingChoice === 'ms'
                          ? 'bg-purple-700 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      MS Heavy Casing
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOwnerCasingChoiceChange('pvc')}
                      className={`px-2.5 py-1 rounded font-bold transition-colors ${
                        ownerCasingChoice === 'pvc'
                          ? 'bg-purple-700 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      PVC Casing (₹100/ft)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOwnerCasingChoiceChange('both')}
                      className={`px-2.5 py-1 rounded font-bold transition-colors ${
                        ownerCasingChoice === 'both'
                          ? 'bg-purple-700 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Both (MS + PVC)
                    </button>
                  </div>
                </div>

                {/* Sub-inputs for Casing */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
                  {/* MS Heavy Casing Pipe */}
                  {(ownerCasingChoice === 'ms' || ownerCasingChoice === 'both') && (
                    <div className="bg-white p-3 rounded-lg border border-purple-200 shadow-sm">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-bold text-slate-900">MS Heavy Casing Pipe</span>
                        <span className="text-[10px] text-purple-700 font-semibold bg-purple-50 px-1.5 py-0.5 rounded border border-purple-100">
                          No fixed default rate
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div>
                          <label className="text-[10px] text-slate-500 block mb-0.5">Feet (ft)</label>
                          <input
                            type="number"
                            value={ownerMsCasingQty || ''}
                            onChange={(e) => handleOwnerMsCasingQtyChange(Math.max(0, Number(e.target.value)))}
                            className="w-full bg-slate-50 border border-slate-300 rounded p-1.5 font-mono text-center font-bold"
                            placeholder="Feet"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-500 block mb-0.5">Rate (₹/ft)</label>
                          <input
                            type="number"
                            value={ownerMsCasingRate || ''}
                            onChange={(e) => handleOwnerMsCasingRateChange(Math.max(0, Number(e.target.value)))}
                            className="w-full bg-slate-50 border border-slate-300 rounded p-1.5 font-mono text-center font-bold"
                            placeholder="Rate"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-500 block mb-0.5">Amount (₹)</label>
                          <input
                            type="number"
                            value={ownerMsCasingAmount || ''}
                            onChange={(e) => handleOwnerMsCasingAmountChange(Math.max(0, Number(e.target.value)))}
                            className="w-full bg-purple-50/70 border border-purple-300 text-purple-950 font-black rounded p-1.5 font-mono text-right"
                            placeholder="Amount"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* PVC Casing */}
                  {(ownerCasingChoice === 'pvc' || ownerCasingChoice === 'both') && (
                    <div className="bg-white p-3 rounded-lg border border-purple-200 shadow-sm">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-bold text-slate-900">PVC Casing</span>
                        <span className="text-[10px] text-emerald-700 font-semibold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100">
                          Default: ₹100/ft (Editable)
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div>
                          <label className="text-[10px] text-slate-500 block mb-0.5">Feet (ft)</label>
                          <input
                            type="number"
                            value={ownerPvcCasingQty || ''}
                            onChange={(e) => handleOwnerPvcCasingQtyChange(Math.max(0, Number(e.target.value)))}
                            className="w-full bg-slate-50 border border-slate-300 rounded p-1.5 font-mono text-center font-bold"
                            placeholder="Feet"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-500 block mb-0.5">Rate (₹/ft)</label>
                          <input
                            type="number"
                            value={ownerPvcCasingRate || ''}
                            onChange={(e) => handleOwnerPvcCasingRateChange(Math.max(0, Number(e.target.value)))}
                            className="w-full bg-slate-50 border border-slate-300 rounded p-1.5 font-mono text-center font-bold"
                            placeholder="100"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-500 block mb-0.5">Amount (₹)</label>
                          <input
                            type="number"
                            value={ownerPvcCasingAmount || ''}
                            onChange={(e) => handleOwnerPvcCasingAmountChange(Math.max(0, Number(e.target.value)))}
                            className="w-full bg-emerald-50/70 border border-emerald-300 text-emerald-950 font-black rounded p-1.5 font-mono text-right"
                            placeholder="Amount"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {ownerCasingChoice === 'none' && (
                    <div className="md:col-span-2 text-center py-2 text-xs text-purple-800/80 font-medium italic">
                      No casing selected for this owner bill (₹0).
                    </div>
                  )}
                </div>
              </div>

              {/* Items 3 to 7: Joint Welding, Rig Transport, Hole - Rod, Timing, Timing Rod */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {/* 3. Joint Welding Charges */}
                <div className={`p-3 rounded-lg border shadow-sm transition-colors ${ownerWeldingEnabled ? 'bg-white border-purple-300 ring-1 ring-purple-200' : 'bg-slate-50 border-slate-200 opacity-90'}`}>
                  <div className="flex items-center justify-between mb-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ownerWeldingEnabled}
                        onChange={(e) => handleOwnerWeldingToggle(e.target.checked)}
                        className="rounded border-slate-300 text-purple-600 focus:ring-purple-500"
                      />
                      <span className="text-xs font-bold text-slate-900">Joint Welding Charges</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Joints</span>
                      <input
                        type="number"
                        value={ownerWeldingQty || ''}
                        disabled={!ownerWeldingEnabled}
                        onChange={(e) => handleOwnerWeldingQtyChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-center font-bold"
                        placeholder="Qty"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Rate / Joint</span>
                      <input
                        type="number"
                        value={ownerWeldingRate || ''}
                        disabled={!ownerWeldingEnabled}
                        onChange={(e) => handleOwnerWeldingRateChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-center font-bold"
                        placeholder="250"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Total (₹)</span>
                      <input
                        type="number"
                        value={ownerWeldingAmount || ''}
                        disabled={!ownerWeldingEnabled}
                        onChange={(e) => handleOwnerWeldingAmountChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-right font-black text-slate-900"
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>

                {/* 4. Rig Transport */}
                <div className={`p-3 rounded-lg border shadow-sm transition-colors ${ownerTransportEnabled ? 'bg-white border-purple-300 ring-1 ring-purple-200' : 'bg-slate-50 border-slate-200 opacity-90'}`}>
                  <div className="flex items-center justify-between mb-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ownerTransportEnabled}
                        onChange={(e) => handleOwnerTransportToggle(e.target.checked)}
                        className="rounded border-slate-300 text-purple-600 focus:ring-purple-500"
                      />
                      <span className="text-xs font-bold text-slate-900">Rig Transport</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Trips</span>
                      <input
                        type="number"
                        value={ownerTransportQty || ''}
                        disabled={!ownerTransportEnabled}
                        onChange={(e) => handleOwnerTransportQtyChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-center font-bold"
                        placeholder="1"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Rate / Trip</span>
                      <input
                        type="number"
                        value={ownerTransportRate || ''}
                        disabled={!ownerTransportEnabled}
                        onChange={(e) => handleOwnerTransportRateChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-center font-bold"
                        placeholder="2500"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Total (₹)</span>
                      <input
                        type="number"
                        value={ownerTransportAmount || ''}
                        disabled={!ownerTransportEnabled}
                        onChange={(e) => handleOwnerTransportAmountChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-right font-black text-slate-900"
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>

                {/* 5. Hole – Rod */}
                <div className={`p-3 rounded-lg border shadow-sm transition-colors ${ownerHoleRodEnabled ? 'bg-white border-purple-300 ring-1 ring-purple-200' : 'bg-slate-50 border-slate-200 opacity-90'}`}>
                  <div className="flex items-center justify-between mb-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ownerHoleRodEnabled}
                        onChange={(e) => handleOwnerHoleRodToggle(e.target.checked)}
                        className="rounded border-slate-300 text-purple-600 focus:ring-purple-500"
                      />
                      <span className="text-xs font-bold text-slate-900">Hole – Rod</span>
                    </label>
                    <span className="text-[9.5px] text-purple-700 bg-purple-50 px-1 py-0.5 rounded font-semibold">
                      ₹1,000/rod
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Rods</span>
                      <input
                        type="number"
                        value={ownerHoleRodQty || ''}
                        disabled={!ownerHoleRodEnabled}
                        onChange={(e) => handleOwnerHoleRodQtyChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-center font-bold"
                        placeholder="1"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Rate / Rod</span>
                      <input
                        type="number"
                        value={ownerHoleRodRate || ''}
                        disabled={!ownerHoleRodEnabled}
                        onChange={(e) => handleOwnerHoleRodRateChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-center font-bold"
                        placeholder="1000"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Total (₹)</span>
                      <input
                        type="number"
                        value={ownerHoleRodAmount || ''}
                        disabled={!ownerHoleRodEnabled}
                        onChange={(e) => handleOwnerHoleRodAmountChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-right font-black text-slate-900"
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>

                {/* 6. Timing */}
                <div className={`p-3 rounded-lg border shadow-sm transition-colors ${ownerTimingEnabled ? 'bg-white border-purple-300 ring-1 ring-purple-200' : 'bg-slate-50 border-slate-200 opacity-90'}`}>
                  <div className="flex items-center justify-between mb-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ownerTimingEnabled}
                        onChange={(e) => handleOwnerTimingToggle(e.target.checked)}
                        className="rounded border-slate-300 text-purple-600 focus:ring-purple-500"
                      />
                      <span className="text-xs font-bold text-slate-900">Timing</span>
                    </label>
                    <span className="text-[9.5px] text-purple-700 bg-purple-50 px-1 py-0.5 rounded font-semibold">
                      ₹15,000/hr
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Hours</span>
                      <input
                        type="number"
                        value={ownerTimingQty || ''}
                        disabled={!ownerTimingEnabled}
                        onChange={(e) => handleOwnerTimingQtyChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-center font-bold"
                        placeholder="1"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Rate / Hour</span>
                      <input
                        type="number"
                        value={ownerTimingRate || ''}
                        disabled={!ownerTimingEnabled}
                        onChange={(e) => handleOwnerTimingRateChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-center font-bold"
                        placeholder="15000"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Total (₹)</span>
                      <input
                        type="number"
                        value={ownerTimingAmount || ''}
                        disabled={!ownerTimingEnabled}
                        onChange={(e) => handleOwnerTimingAmountChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-right font-black text-slate-900"
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>

                {/* 7. Timing Rod */}
                <div className={`p-3 rounded-lg border shadow-sm transition-colors ${ownerTimingRodEnabled ? 'bg-white border-purple-300 ring-1 ring-purple-200' : 'bg-slate-50 border-slate-200 opacity-90'}`}>
                  <div className="flex items-center justify-between mb-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ownerTimingRodEnabled}
                        onChange={(e) => handleOwnerTimingRodToggle(e.target.checked)}
                        className="rounded border-slate-300 text-purple-600 focus:ring-purple-500"
                      />
                      <span className="text-xs font-bold text-slate-900">Timing Rod</span>
                    </label>
                    <span className="text-[9.5px] text-purple-700 bg-purple-50 px-1 py-0.5 rounded font-semibold">
                      ₹3,000/rod
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Rods</span>
                      <input
                        type="number"
                        value={ownerTimingRodQty || ''}
                        disabled={!ownerTimingRodEnabled}
                        onChange={(e) => handleOwnerTimingRodQtyChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-center font-bold"
                        placeholder="1"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Rate / Rod</span>
                      <input
                        type="number"
                        value={ownerTimingRodRate || ''}
                        disabled={!ownerTimingRodEnabled}
                        onChange={(e) => handleOwnerTimingRodRateChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-center font-bold"
                        placeholder="3000"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Total (₹)</span>
                      <input
                        type="number"
                        value={ownerTimingRodAmount || ''}
                        disabled={!ownerTimingRodEnabled}
                        onChange={(e) => handleOwnerTimingRodAmountChange(Math.max(0, Number(e.target.value)))}
                        className="w-full bg-slate-50 border border-slate-300 rounded p-1 font-mono text-right font-black text-slate-900"
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>

                {/* Other Custom Charges (Optional) */}
                <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-sm md:col-span-1">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-slate-800">Other Custom Charges</span>
                    <button
                      type="button"
                      onClick={handleAddOtherCharge}
                      className="text-[10px] text-purple-600 font-bold hover:underline flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" /> Add Item
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-28 overflow-y-auto pr-1">
                    {otherCharges.map(c => (
                      <div key={c.id} className="flex items-center gap-1.5 text-xs">
                        <input
                          type="text"
                          value={c.description}
                          placeholder="Description"
                          onChange={(e) => handleUpdateOtherCharge(c.id, 'description', e.target.value)}
                          className="flex-1 bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-xs"
                        />
                        <span className="text-slate-500">₹</span>
                        <input
                          type="number"
                          value={c.amount}
                          onChange={(e) => handleUpdateOtherCharge(c.id, 'amount', e.target.value)}
                          className="w-16 bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-xs font-mono text-right"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveOtherCharge(c.id)}
                          className="text-slate-400 hover:text-red-500"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                    {otherCharges.length === 0 && (
                      <p className="text-[10px] text-slate-400 italic">No custom charges added</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Remarks & Notes */}
          <div className="pt-4">
            {!isOwnerBill ? (
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  {billType === 'REBORE' ? 'Re-Borewell Notes & Flushing Details' : 'Customer Notes & Payment Terms'}
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={billType === 'REBORE' ? 'e.g. Flushing: 200 ft, standard payment terms' : 'Payment terms, remarks...'}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 text-xs text-slate-800"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-purple-900 uppercase tracking-wider mb-1.5">
                  Internal Owner Statement Remarks (Strictly Internal)
                </label>
                <input
                  type="text"
                  value={internalRemarks}
                  onChange={(e) => setInternalRemarks(e.target.value)}
                  placeholder="Internal equipment, crew performance, diesel consumption remarks..."
                  className="w-full bg-purple-50/50 border border-purple-200 rounded-lg p-2.5 text-xs text-purple-950 font-medium"
                />
              </div>
            )}
          </div>
        </div>

        {/* Footer Summary Bar */}
        <div className="bg-[#121927] text-white p-4 md:px-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 shrink-0">
          <div className="flex items-center gap-6">
            <div>
              <span className="text-[10px] text-slate-400 block uppercase font-bold tracking-wider">
                DRILLING CHARGES
              </span>
              <span className="font-mono text-sm font-bold text-slate-200">
                {formatINR(calculation.drillingSubtotal)}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block uppercase font-bold tracking-wider">
                {isOwnerBill ? 'OWNER TOTAL EXPENSES' : 'GRAND TOTAL'}
              </span>
              <span className="font-mono text-lg font-black text-cyan-400">
                {formatINR(calculation.grandTotal)}
              </span>
            </div>
            {!isOwnerBill ? (
              <>
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase font-bold tracking-wider">
                    ALLOCATED PAYMENTS
                  </span>
                  <span className="font-mono text-sm font-bold text-emerald-400">
                    {formatINR(totalPaid)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase font-bold tracking-wider">
                    PENDING BALANCE
                  </span>
                  <span className="font-mono text-sm font-black text-amber-400">
                    {formatINR(pendingBalance)}
                  </span>
                </div>
              </>
            ) : (
              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-bold tracking-wider">
                  MATERIALS &amp; CHARGES
                </span>
                <span className="font-mono text-sm font-bold text-purple-300">
                  {formatINR(calculation.grandTotal - calculation.drillingSubtotal)}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveBill}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-lg shadow-blue-600/30 transition-all cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" /> {initialBill ? `Save & Update ${billType} Bill` : `Save & Generate ${billType} Bill`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
