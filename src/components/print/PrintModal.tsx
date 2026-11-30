// Sri Balaji Borewells - Dedicated Multi-Size Print & PDF Engine (4x6, A4, A5, Custom)
import React, { useState, useRef, useEffect } from 'react';
import { X, Printer, Download, Settings, RefreshCw, ZoomIn, ZoomOut, FileText, Image } from 'lucide-react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { Bill, CompanySettings, PaperSize, ColorMode, PrintOrientation } from '../../types';
import { formatINR, numberToIndianWords, calculateDepthCharges } from '../../utils/depthCalculator';
import { Logo } from '../common/Logo';

interface PrintModalProps {
  bill: Bill;
  settings: CompanySettings;
  isOpen: boolean;
  onClose: () => void;
  initialAction?: 'print' | 'pdf' | 'jpeg';
}

/**
 * Ensures all images and web fonts are fully loaded before capturing
 */
async function waitForElementAssets(element: HTMLElement): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Font wait timeout fallback
    }
  }

  const images = Array.from(element.querySelectorAll<HTMLImageElement>('img'));
  const imagePromises = images.map(img => {
    if (img.complete && img.naturalWidth > 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const onDone = () => {
        img.removeEventListener('load', onDone);
        img.removeEventListener('error', onDone);
        resolve();
      };
      img.addEventListener('load', onDone);
      img.addEventListener('error', onDone);
      setTimeout(resolve, 2000);
    });
  });

  await Promise.all(imagePromises);
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 60)));
}

/**
 * Mathematical conversion of OKLCH to standard sRGB string as a 100% fail-safe fallback.
 */
function oklchToRgbString(str: string): string | null {
  const match = str.match(/oklch\(\s*([\d.]+%?)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)/i);
  if (!match) return null;
  const L = match[1].endsWith('%') ? parseFloat(match[1]) / 100 : parseFloat(match[1]);
  const C = parseFloat(match[2]);
  const H = parseFloat(match[3]);
  const A = match[4] ? (match[4].endsWith('%') ? parseFloat(match[4]) / 100 : parseFloat(match[4])) : 1;
  const hRad = (H * Math.PI) / 180;
  const a = C * Math.cos(hRad);
  const b = C * Math.sin(hRad);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  const gamma = (val: number) => {
    const clamped = Math.max(0, Math.min(1, val));
    return clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  };
  const R = Math.round(gamma(rLin) * 255);
  const G = Math.round(gamma(gLin) * 255);
  const B = Math.round(gamma(bLin) * 255);
  return A < 1 ? `rgba(${R}, ${G}, ${B}, ${A.toFixed(3)})` : `rgb(${R}, ${G}, ${B})`;
}

const MODERN_COLOR_REGEX = /(?:oklch|oklab|lab|lch|color)\([^)]+\)/gi;

function hasModernColor(val?: string | null): boolean {
  if (!val) return false;
  return /oklch|oklab|lab|lch|color\(/i.test(val);
}

function createSafeColorConverter(clonedDoc: Document) {
  const canvas = clonedDoc.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const cache = new Map<string, string>();

  return function toSafeColor(raw: string): string {
    if (!raw) return raw;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'transparent') return 'rgba(0, 0, 0, 0)';
    if (trimmed === 'inherit' || trimmed === 'initial' || trimmed === 'unset' || trimmed === 'currentColor') {
      return trimmed;
    }
    // Standard hex or rgb/rgba that doesn't need conversion
    if (/^#(?:[0-9a-fA-F]{3,8})$/.test(trimmed)) return trimmed;
    if (/^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+\s*)?\)$/.test(trimmed)) return trimmed;

    if (cache.has(trimmed)) {
      return cache.get(trimmed)!;
    }

    // 1. Try native browser 2D canvas rasterization for exact sRGB color
    if (ctx) {
      try {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillStyle = trimmed;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        const alpha = +(a / 255).toFixed(3);
        const result = alpha === 1 ? `rgb(${r}, ${g}, ${b})` : (alpha === 0 ? 'rgba(0, 0, 0, 0)' : `rgba(${r}, ${g}, ${b}, ${alpha})`);
        cache.set(trimmed, result);
        return result;
      } catch {
        // Fall back to math converter
      }
    }

    // 2. Mathematical OKLCH fallback
    const fallback = oklchToRgbString(trimmed);
    if (fallback) {
      cache.set(trimmed, fallback);
      return fallback;
    }

    return trimmed;
  };
}

function replaceModernColorsInText(text: string, toSafeColor: (c: string) => string): string {
  if (!text || !hasModernColor(text)) return text;
  return text.replace(MODERN_COLOR_REGEX, (match) => toSafeColor(match));
}

/**
 * Normalizes all modern CSS colors (oklch, oklab, lab, lch, color()),
 * neutralizes pseudo-elements, sanitizes stylesheets, and visually isolates
 * the bill inside the cloned document before html2canvas begins rendering.
 */
function sanitizeClonedBillForCapture(clonedDoc: Document, clonedEl: HTMLElement) {
  const toSafeColor = createSafeColorConverter(clonedDoc);

  // 1. Root Document & Body normalizations
  if (clonedDoc.documentElement) {
    clonedDoc.documentElement.style.backgroundColor = '#ffffff';
    clonedDoc.documentElement.style.color = '#000000';
  }
  if (clonedDoc.body) {
    clonedDoc.body.style.backgroundColor = '#ffffff';
    clonedDoc.body.style.color = '#000000';
    clonedDoc.body.style.margin = '0';
    clonedDoc.body.style.padding = '0';
  }

  // 2. Normalize all <style> elements in clonedDoc.head (Tailwind v4 themes & variables)
  const styleTags = Array.from(clonedDoc.querySelectorAll('style'));
  for (const tag of styleTags) {
    try {
      if (tag.textContent && hasModernColor(tag.textContent)) {
        tag.textContent = replaceModernColorsInText(tag.textContent, toSafeColor);
      }
    } catch {
      // Continue even if an individual style element cannot be rewritten
    }
  }

  // 3. Inject global safety overrides for pseudo-elements and shadows
  const safetyStyle = clonedDoc.createElement('style');
  safetyStyle.id = 'html2canvas-safe-bill-capture-override';
  safetyStyle.textContent = `
    *, *::before, *::after {
      box-shadow: none !important;
      text-shadow: none !important;
      -webkit-text-stroke-color: transparent !important;
    }
    *::before, *::after {
      border-color: transparent !important;
      outline-color: transparent !important;
      text-decoration-color: transparent !important;
      background-color: transparent !important;
      color: inherit !important;
    }
  `;
  clonedDoc.head.appendChild(safetyStyle);

  // 4. Reset outer wrappers and isolate bill
  const transformWrapper = clonedEl.closest('.print-modal-transform-wrapper') as HTMLElement | null;
  if (transformWrapper) {
    transformWrapper.style.transform = 'none';
    transformWrapper.style.boxShadow = 'none';
    transformWrapper.style.border = 'none';
    transformWrapper.style.margin = '0 auto';
  }

  clonedEl.style.transform = 'none';
  clonedEl.style.boxShadow = 'none';
  clonedEl.style.position = 'static';
  clonedEl.style.backgroundColor = '#ffffff';
  clonedEl.style.color = '#000000';

  // Hide extraneous siblings in clonedDoc.body outside the bill hierarchy
  const billAncestors = new Set<Element>();
  let curr: Element | null = clonedEl;
  while (curr && curr !== clonedDoc.body) {
    billAncestors.add(curr);
    curr = curr.parentElement;
  }
  Array.from(clonedDoc.body.children).forEach((child) => {
    if (!billAncestors.has(child)) {
      (child as HTMLElement).style.display = 'none';
    }
  });

  // 5. Deep element-by-element sanitization on clonedEl and all descendants
  const colorProps = [
    'color',
    'background-color',
    'border-top-color',
    'border-right-color',
    'border-bottom-color',
    'border-left-color',
    'outline-color',
    'text-decoration-color',
    '-webkit-text-stroke-color',
  ];

  const allNodes = [clonedEl, ...clonedEl.querySelectorAll('*')];
  const win = clonedDoc.defaultView || window;

  for (const node of allNodes) {
    if (!(node instanceof Element)) continue;
    const target = node as HTMLElement | SVGElement;
    const cs = win.getComputedStyle(node);
    if (!cs) continue;

    // Check each color property
    for (const prop of colorProps) {
      const val = cs.getPropertyValue(prop);
      if (hasModernColor(val)) {
        const safe = toSafeColor(val);
        target.style.setProperty(prop, safe, 'important');
      }
    }

    // Shadows
    const bs = cs.getPropertyValue('box-shadow');
    if (bs && bs !== 'none') {
      if (hasModernColor(bs)) {
        target.style.setProperty('box-shadow', replaceModernColorsInText(bs, toSafeColor), 'important');
      }
    } else {
      target.style.setProperty('box-shadow', 'none', 'important');
    }

    const ts = cs.getPropertyValue('text-shadow');
    if (ts && ts !== 'none') {
      if (hasModernColor(ts)) {
        target.style.setProperty('text-shadow', replaceModernColorsInText(ts, toSafeColor), 'important');
      }
    } else {
      target.style.setProperty('text-shadow', 'none', 'important');
    }

    // Gradients / background-image
    const bgImg = cs.getPropertyValue('background-image');
    if (bgImg && bgImg !== 'none' && hasModernColor(bgImg)) {
      target.style.setProperty('background-image', replaceModernColorsInText(bgImg, toSafeColor), 'important');
    }

    // SVG elements
    if (node instanceof SVGElement || node.namespaceURI === 'http://www.w3.org/2000/svg') {
      const fillAttr = node.getAttribute('fill');
      if (hasModernColor(fillAttr)) {
        node.setAttribute('fill', toSafeColor(fillAttr!));
      }
      const fillStyle = cs.getPropertyValue('fill');
      if (hasModernColor(fillStyle)) {
        target.style.setProperty('fill', toSafeColor(fillStyle), 'important');
      }

      const strokeAttr = node.getAttribute('stroke');
      if (hasModernColor(strokeAttr)) {
        node.setAttribute('stroke', toSafeColor(strokeAttr!));
      }
      const strokeStyle = cs.getPropertyValue('stroke');
      if (hasModernColor(strokeStyle)) {
        target.style.setProperty('stroke', toSafeColor(strokeStyle), 'important');
      }

      const stopColor = cs.getPropertyValue('stop-color');
      if (hasModernColor(stopColor)) {
        target.style.setProperty('stop-color', toSafeColor(stopColor), 'important');
      }
    }
  }
}

/**
 * Captures the bill sheet into an HTML Canvas with full OKLCH color normalization,
 * ensuring high resolution and correct paper proportions.
 */
async function captureBillSheet(
  element: HTMLElement,
  options?: {
    scale?: number;
    colorMode?: ColorMode;
  }
): Promise<HTMLCanvasElement> {
  await waitForElementAssets(element);

  // Temporarily reset any outer transform scaling on the preview wrapper so
  // html2canvas measures the exact unscaled natural layout of the bill sheet.
  const wrapper = element.closest('.print-modal-transform-wrapper') as HTMLElement | null;
  const savedTransform = wrapper ? wrapper.style.transform : '';
  if (wrapper) {
    wrapper.style.transform = 'none';
  }

  try {
    const canvas = await html2canvas(element, {
      scale: options?.scale || 2.5,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      logging: false,
      scrollX: 0,
      scrollY: 0,
      onclone: (clonedDoc, clonedEl) => {
        sanitizeClonedBillForCapture(clonedDoc, clonedEl);
      },
    });

    // If black and white mode is active, apply contrast-enhanced grayscale directly onto the canvas pixels
    if (options?.colorMode === 'bw') {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        try {
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const data = imgData.data;
          for (let i = 0; i < data.length; i += 4) {
            const gray = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
            const adjusted = Math.max(0, Math.min(255, Math.round((gray - 128) * 1.2 + 128)));
            data[i] = adjusted;
            data[i + 1] = adjusted;
            data[i + 2] = adjusted;
          }
          ctx.putImageData(imgData, 0, 0);
        } catch {
          // Canvas tainted fallback - ignore pixel manipulation
        }
      }
    }

    return canvas;
  } finally {
    if (wrapper) {
      wrapper.style.transform = savedTransform;
    }
  }
}

export const PrintModal: React.FC<PrintModalProps> = ({
  bill,
  settings,
  isOpen,
  onClose,
  initialAction,
}) => {
  const [paperSize, setPaperSize] = useState<PaperSize>(settings.defaultPrintSettings?.paperSize || '4x6');
  const [customWidthMm, setCustomWidthMm] = useState<number>(101.6);
  const [customHeightMm, setCustomHeightMm] = useState<number>(152.4);
  const [orientation, setOrientation] = useState<PrintOrientation>('portrait');
  const [colorMode, setColorMode] = useState<ColorMode>('color');
  const [layoutDensity, setLayoutDensity] = useState<'compact' | 'detailed'>('compact');
  const [scalePercent, setScalePercent] = useState<number>(100);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [isGeneratingJpeg, setIsGeneratingJpeg] = useState<boolean>(false);
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [showPrintControls, setShowPrintControls] = useState<boolean>(false);

  const printAreaRef = useRef<HTMLDivElement>(null);

  // Paper Dimensions in Millimeters
  const getPaperDimensions = () => {
    switch (paperSize) {
      case '4x6':
        return orientation === 'portrait' ? { w: 101.6, h: 152.4 } : { w: 152.4, h: 101.6 };
      case 'A4':
        return orientation === 'portrait' ? { w: 210, h: 297 } : { w: 297, h: 210 };
      case 'A5':
        return orientation === 'portrait' ? { w: 148, h: 210 } : { w: 210, h: 148 };
      case 'Custom':
        return { w: customWidthMm || 100, h: customHeightMm || 150 };
      default:
        return { w: 101.6, h: 152.4 };
    }
  };

  const { w: paperWidthMm, h: paperHeightMm } = getPaperDimensions();
  const is4x6 = paperSize === '4x6';

  const cleanBillNumber = String(bill.billNumber || bill.id || '1234').replace(/[^a-zA-Z0-9_-]/g, '');

  // 1. Direct Browser Print with exact layout isolation
  const handleDirectPrint = async () => {
    setIsPrinting(true);
    try {
      if (printAreaRef.current) {
        await waitForElementAssets(printAreaRef.current);
      }

      const styleId = 'dynamic-print-page-style';
      let styleTag = document.getElementById(styleId) as HTMLStyleElement | null;
      if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = styleId;
        document.head.appendChild(styleTag);
      }

      styleTag.innerHTML = `
        @media print {
          @page {
            size: ${paperWidthMm}mm ${paperHeightMm}mm;
            margin: ${is4x6 ? '3mm' : '8mm'};
          }
          html, body {
            width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #000000 !important;
            overflow: visible !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          /* Hide all UI elements outside the print modal */
          #root > *:not(.print-modal-root),
          nav,
          header.app-header,
          aside,
          .no-print,
          .print-modal-header,
          .print-modal-drawer,
          button {
            display: none !important;
            visibility: hidden !important;
          }

          .print-modal-root {
            position: static !important;
            inset: auto !important;
            z-index: auto !important;
            width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
            overflow: visible !important;
            background: transparent !important;
            backdrop-filter: none !important;
            padding: 0 !important;
            margin: 0 !important;
            display: block !important;
          }

          .print-modal-body {
            position: static !important;
            width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
            overflow: visible !important;
            background: transparent !important;
            padding: 0 !important;
            margin: 0 !important;
            display: block !important;
          }

          .print-modal-transform-wrapper {
            transform: none !important;
            box-shadow: none !important;
            border: none !important;
            width: 100% !important;
            margin: 0 auto !important;
          }

          #print-document {
            display: block !important;
            visibility: visible !important;
            position: static !important;
            width: 100% !important;
            max-width: ${paperWidthMm}mm !important;
            margin: 0 auto !important;
            padding: ${is4x6 ? '4mm' : '8mm'} !important;
            box-shadow: none !important;
            background: #ffffff !important;
            color: #000000 !important;
            box-sizing: border-box !important;
          }

          #print-document * {
            visibility: visible !important;
          }
        }
      `;

      window.print();
    } catch (err: any) {
      console.error('Failed to trigger print:', err);
      alert(`Error printing bill: ${err?.message || 'Please try again.'}`);
    } finally {
      setIsPrinting(false);
    }
  };

  // 2. High-Quality PDF Download
  const handleDownloadPdf = async () => {
    if (!printAreaRef.current) return;
    setIsGeneratingPdf(true);

    try {
      const element = printAreaRef.current;
      const canvas = await captureBillSheet(element, {
        scale: 2.5,
        colorMode,
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const imgWidthMm = paperWidthMm;
      const imgHeightMm = (canvas.height * imgWidthMm) / canvas.width;

      const finalPdfHeightMm = (paperSize === 'A4' || paperSize === 'A5')
        ? Math.max(paperHeightMm, imgHeightMm)
        : Math.max(paperHeightMm, imgHeightMm);

      const pdf = new jsPDF({
        orientation: orientation,
        unit: 'mm',
        format: [imgWidthMm, finalPdfHeightMm],
      });

      pdf.addImage(imgData, 'JPEG', 0, 0, imgWidthMm, imgHeightMm);
      const filename = `SKBS-Bill-${cleanBillNumber}.pdf`;
      pdf.save(filename);
    } catch (err: any) {
      console.error('Failed to generate PDF:', err);
      alert(`Error generating PDF: ${err?.message || 'Please try again or use direct print.'}`);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // 3. High-Resolution JPEG Download (Direct download, WhatsApp ready)
  const handleDownloadJpeg = async () => {
    if (!printAreaRef.current) return;
    setIsGeneratingJpeg(true);

    try {
      const element = printAreaRef.current;
      const canvas = await captureBillSheet(element, {
        scale: 2.5,
        colorMode,
      });

      const filename = `SKBS-Bill-${cleanBillNumber}.jpg`;

      const downloadBlobOrUrl = (blob: Blob | null) => {
        if (blob) {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          setTimeout(() => {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
          }, 1500);
        } else {
          // Data URL fallback if blob creation fails
          const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
          const a = document.createElement('a');
          a.href = dataUrl;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          setTimeout(() => {
            document.body.removeChild(a);
          }, 1500);
        }
      };

      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob((blob) => {
          downloadBlobOrUrl(blob);
        }, 'image/jpeg', 0.95);
      } else {
        downloadBlobOrUrl(null);
      }
    } catch (err: any) {
      console.error('Failed to generate JPEG:', err);
      alert(`Error generating JPEG: ${err?.message || 'Please try again'}`);
    } finally {
      setIsGeneratingJpeg(false);
    }
  };

  // Auto-trigger action if invoked from menu with initialAction
  useEffect(() => {
    if (!isOpen || !initialAction) return;

    const timer = setTimeout(() => {
      if (initialAction === 'pdf') {
        void handleDownloadPdf();
      } else if (initialAction === 'jpeg') {
        void handleDownloadJpeg();
      } else if (initialAction === 'print') {
        void handleDirectPrint();
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [isOpen, initialAction, bill.id]);

  if (!isOpen) return null;

  const isReboreBill = bill.billType === 'REBORE';
  const isOwnerReboreBill = bill.billType === 'OWNER_REBORE';
  const isOwnerBill = bill.billType === 'OWNER';
  const isCustomerBill = bill.billType === 'CUSTOMER';
  const isAnyRebore = isReboreBill || isOwnerReboreBill;
  const isAnyOwner = isOwnerBill || isOwnerReboreBill;

  // For REBORE / OWNER_REBORE bills: Extract dynamic Flushing depth, rate, amount, and drilling depth
  const flushingCharge = bill.calculation?.otherCharges?.find(c =>
    /flush|old\s*bore/i.test(c.description)
  );

  let reboreFlushingFeet = 0;
  let reboreFlushingRate = 0;
  const reboreFlushingAmount = flushingCharge ? flushingCharge.amount : 0;

  if (flushingCharge) {
    const feetMatch = flushingCharge.description.match(/(\d+)\s*(?:ft|feet)?/i);
    if (feetMatch) reboreFlushingFeet = Number(feetMatch[1]);
    const rateMatch = flushingCharge.description.match(/@\s*₹?\s*(\d+)/i);
    if (rateMatch) reboreFlushingRate = Number(rateMatch[1]);
    if (!reboreFlushingRate && reboreFlushingFeet > 0 && reboreFlushingAmount > 0) {
      reboreFlushingRate = Math.round(reboreFlushingAmount / reboreFlushingFeet);
    }
  }

  if (reboreFlushingFeet === 0) {
    const textToScan = `${bill.notes || ''} ${bill.internalRemarks || ''}`;
    const flushMatch = textToScan.match(/flush(?:ing)?\s*[:=-]?\s*(\d+)\s*(?:ft|feet)?/i);
    if (flushMatch) {
      reboreFlushingFeet = Number(flushMatch[1]);
    } else if (isOwnerReboreBill && bill.calculation?.slabRows?.[0]?.fromFeet > 0) {
      reboreFlushingFeet = bill.calculation.slabRows[0].fromFeet;
    }
  }

  // Dynamic slab rows from calculation snapshot, or re-derived dynamically
  const drillingSlabRows = (() => {
    if (bill.calculation?.slabRows && bill.calculation.slabRows.length > 0) {
      if (isAnyRebore && reboreFlushingFeet > 0 && bill.calculation.slabRows[0]?.fromFeet < reboreFlushingFeet) {
        const rateCfg = settings.defaultRates;
        if (rateCfg) {
          return calculateDepthCharges({
            totalDepth: bill.totalDepth,
            startDepth: reboreFlushingFeet,
            splitOpenEndedSlabs: true,
            rateConfig: rateCfg,
          }).slabRows;
        }
      }
      return bill.calculation.slabRows;
    }
    if (settings.defaultRates && bill.totalDepth > 0) {
      return calculateDepthCharges({
        totalDepth: bill.totalDepth,
        startDepth: isAnyRebore ? reboreFlushingFeet : 0,
        splitOpenEndedSlabs: isAnyRebore,
        rateConfig: settings.defaultRates,
      }).slabRows;
    }
    return [];
  })();

  const drilledSlabFeet = drillingSlabRows.reduce((sum, r) => sum + r.feetInSlab, 0);
  const reboreDrillFeet = isAnyRebore
    ? (drilledSlabFeet || Math.max(0, bill.totalDepth - reboreFlushingFeet))
    : (drilledSlabFeet || bill.totalDepth);
  const reboreTotalFt = isAnyRebore
    ? (reboreFlushingFeet + reboreDrillFeet)
    : bill.totalDepth;

  const reboreOtherCharges = (bill.calculation?.otherCharges || []).filter(c =>
    !/flush|old\s*bore/i.test(c.description)
  );

  const isOldBuggyReboreSnapshot = isReboreBill && reboreFlushingFeet > 0 && Boolean(bill.calculation?.slabRows?.[0] && bill.calculation.slabRows[0].fromFeet < reboreFlushingFeet);
  
  const effectiveGrandTotal = isOldBuggyReboreSnapshot
    ? (reboreFlushingAmount + drillingSlabRows.reduce((s, r) => s + r.amount, 0) + (bill.calculation?.casingAmount || 0) + (bill.calculation?.callerAmount || 0) + (bill.calculation?.weldingAmount || 0) + (bill.calculation?.mealsCharge || 0) + (bill.calculation?.transportCharge || 0) + reboreOtherCharges.reduce((s, r) => s + (Number(r.amount) || 0), 0))
    : bill.grandTotal;

  const effectivePendingBalance = isOldBuggyReboreSnapshot
    ? Math.max(0, effectiveGrandTotal - bill.amountReceived)
    : bill.pendingBalance;

  const effectiveWaivedAmount = Math.max(0, effectiveGrandTotal - (bill.amountReceived || 0) - (effectivePendingBalance || 0));

  const isBusy = isPrinting || isGeneratingPdf || isGeneratingJpeg;

  return (
    <div className="print-modal-root fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-between overflow-hidden animate-in fade-in duration-200">
      {/* Top Action Bar */}
      <div className="print-modal-header no-print w-full bg-slate-900 border-b border-slate-800 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-600/30 text-blue-400 rounded-lg">
            <Printer className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              SKBS Bill Center – {bill.billNumber}
              <span className={`text-xs px-2 py-0.5 rounded font-mono font-bold ${
                isReboreBill
                  ? 'bg-blue-600 text-white'
                  : isOwnerReboreBill
                    ? 'bg-amber-600 text-white'
                    : isCustomerBill
                      ? 'bg-blue-600 text-white'
                      : 'bg-purple-600 text-white'
              }`}>
                {bill.billType.replace('_', ' ')} BILL
              </span>
            </h2>
            <p className="text-xs text-slate-400">
              Customer: {bill.customerName} • Borewell: {bill.borewellCode} ({bill.totalDepth} ft)
            </p>
          </div>
        </div>

        {/* Action Buttons & Paper Selectors */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Paper Size selector */}
          <div className="hidden lg:flex bg-slate-800 p-1 rounded-lg border border-slate-700">
            {(['4x6', 'A4', 'A5', 'Custom'] as PaperSize[]).map((sz) => (
              <button
                key={sz}
                onClick={() => setPaperSize(sz)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                  paperSize === sz
                    ? 'bg-blue-600 text-white shadow'
                    : 'text-slate-300 hover:text-white hover:bg-slate-700'
                }`}
              >
                {sz === '4x6' ? '4×6" (Thermal / Mini)' : sz}
              </button>
            ))}
          </div>

          <button
            onClick={() => setShowPrintControls(!showPrintControls)}
            className={`p-2 rounded-lg border transition-colors flex items-center gap-1.5 text-xs font-medium ${
              showPrintControls
                ? 'bg-slate-700 border-slate-600 text-white'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span className="hidden sm:inline">Options</span>
          </button>

          {/* 1. Print Bill */}
          <button
            onClick={handleDirectPrint}
            disabled={isBusy}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow transition-all cursor-pointer"
            title="Print bill to thermal printer or paper"
          >
            {isPrinting ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" /> Preparing Print...
              </>
            ) : (
              <>
                <Printer className="w-4 h-4" /> Print Bill
              </>
            )}
          </button>

          {/* 2. Download PDF */}
          <button
            onClick={handleDownloadPdf}
            disabled={isBusy}
            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow transition-all cursor-pointer"
            title="Download crisp PDF format"
          >
            {isGeneratingPdf ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" /> Generating PDF...
              </>
            ) : (
              <>
                <FileText className="w-4 h-4" /> Download PDF
              </>
            )}
          </button>

          {/* 3. Download JPEG (WhatsApp Ready) */}
          <button
            onClick={handleDownloadJpeg}
            disabled={isBusy}
            className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-500 disabled:bg-amber-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow transition-all cursor-pointer"
            title="Download high-resolution JPEG image (easy to share on WhatsApp)"
          >
            {isGeneratingJpeg ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" /> Generating JPEG...
              </>
            ) : (
              <>
                <Image className="w-4 h-4" /> Download JPEG
              </>
            )}
          </button>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors ml-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Settings Drawer (Collapsible) */}
      {showPrintControls && (
        <div className="print-modal-drawer no-print w-full bg-slate-800 border-b border-slate-700 px-6 py-3 text-slate-200 text-xs flex flex-wrap items-center justify-between gap-4 shrink-0 shadow-md animate-in slide-in-from-top duration-150">
          <div className="flex flex-wrap items-center gap-5">
            {/* Paper Size */}
            <div className="flex items-center gap-2">
              <span className="text-slate-400 font-medium">Paper Size:</span>
              <select
                value={paperSize}
                onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-white focus:outline-none"
              >
                <option value="4x6">4×6 Inches (101.6 × 152.4 mm)</option>
                <option value="A4">A4 (210 × 297 mm)</option>
                <option value="A5">A5 (148 × 210 mm)</option>
                <option value="Custom">Custom Dimensions</option>
              </select>
            </div>

            {/* Custom Dimensions */}
            {paperSize === 'Custom' && (
              <div className="flex items-center gap-2 bg-slate-900 px-2 py-1 rounded border border-slate-700">
                <span>W (mm):</span>
                <input
                  type="number"
                  value={customWidthMm}
                  onChange={(e) => setCustomWidthMm(Number(e.target.value))}
                  className="w-16 bg-slate-800 px-1.5 py-0.5 rounded text-white text-center border border-slate-600"
                />
                <span>H (mm):</span>
                <input
                  type="number"
                  value={customHeightMm}
                  onChange={(e) => setCustomHeightMm(Number(e.target.value))}
                  className="w-16 bg-slate-800 px-1.5 py-0.5 rounded text-white text-center border border-slate-600"
                />
              </div>
            )}

            {/* Orientation */}
            <div className="flex items-center gap-2">
              <span className="text-slate-400 font-medium">Orientation:</span>
              <button
                onClick={() => setOrientation('portrait')}
                className={`px-2 py-1 rounded ${orientation === 'portrait' ? 'bg-blue-600 text-white font-bold' : 'bg-slate-700 text-slate-300'}`}
              >
                Portrait
              </button>
              <button
                onClick={() => setOrientation('landscape')}
                className={`px-2 py-1 rounded ${orientation === 'landscape' ? 'bg-blue-600 text-white font-bold' : 'bg-slate-700 text-slate-300'}`}
              >
                Landscape
              </button>
            </div>

            {/* Color Mode */}
            <div className="flex items-center gap-2">
              <span className="text-slate-400 font-medium">Color:</span>
              <button
                onClick={() => setColorMode('color')}
                className={`px-2 py-1 rounded ${colorMode === 'color' ? 'bg-blue-600 text-white font-bold' : 'bg-slate-700 text-slate-300'}`}
              >
                Color
              </button>
              <button
                onClick={() => setColorMode('bw')}
                className={`px-2 py-1 rounded ${colorMode === 'bw' ? 'bg-slate-950 text-white border border-slate-500 font-bold' : 'bg-slate-700 text-slate-300'}`}
              >
                Mono / B&amp;W
              </button>
            </div>

            {/* Layout Density */}
            <div className="flex items-center gap-2">
              <span className="text-slate-400 font-medium">Layout:</span>
              <button
                onClick={() => setLayoutDensity('compact')}
                className={`px-2 py-1 rounded ${layoutDensity === 'compact' ? 'bg-blue-600 text-white font-bold' : 'bg-slate-700 text-slate-300'}`}
              >
                Compact (Fit)
              </button>
              <button
                onClick={() => setLayoutDensity('detailed')}
                className={`px-2 py-1 rounded ${layoutDensity === 'detailed' ? 'bg-blue-600 text-white font-bold' : 'bg-slate-700 text-slate-300'}`}
              >
                Detailed
              </button>
            </div>
          </div>

          {/* Scale Control */}
          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-medium">Scale:</span>
            <button
              onClick={() => setScalePercent(Math.max(70, scalePercent - 5))}
              className="p-1 bg-slate-700 rounded hover:bg-slate-600 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-white w-10 text-center">{scalePercent}%</span>
            <button
              onClick={() => setScalePercent(Math.min(130, scalePercent + 5))}
              className="p-1 bg-slate-700 rounded hover:bg-slate-600 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Preview Container with Canvas Background */}
      <div className="print-modal-body flex-1 w-full overflow-auto p-4 md:p-8 flex items-center justify-center bg-slate-950/90">
        <div
          style={{
            transform: `scale(${scalePercent / 100})`,
            transformOrigin: 'top center',
            transition: 'transform 0.15s ease-out',
          }}
          className="print-modal-transform-wrapper shadow-2xl rounded-sm"
        >
          {/* Printable Element - Ref captured by html2canvas, PDF, JPEG & direct print */}
          <div
            ref={printAreaRef}
            id="print-document"
            style={{
              width: `${paperWidthMm}mm`,
              minHeight: `${paperHeightMm}mm`,
              boxSizing: 'border-box',
              backgroundColor: '#ffffff',
              color: '#000000',
              filter: colorMode === 'bw' ? 'grayscale(100%) contrast(120%)' : 'none',
            }}
            className={`print-container print-bill-sheet relative ${isReboreBill ? (is4x6 ? 'p-2 text-[9px] leading-tight' : 'p-6 text-xs leading-normal') : (is4x6 ? 'p-3 text-[10px] leading-tight' : 'p-8 text-xs leading-normal')}`}
          >
            {isReboreBill ? (
              /* Dedicated RE-BOREWELL BILL Layout matching reference style and structure */
              <div className="rebore-bill-container font-sans text-black">
                {/* 1. Blue Company Header Banner */}
                <div className="bg-[#1a365d] text-white p-3 md:p-4 rounded-t-sm border border-black flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="bg-white p-1 rounded-sm shrink-0">
                      <Logo 
                        size={is4x6 ? 'print-4x6' : (paperSize === 'A5' ? 'sm' : 'print')} 
                        variant="print" 
                        customLogoUrl="/logo.svg"
                        imageClassName="drop-shadow-none"
                      />
                    </div>
                    <div>
                      <h1 className={`font-black tracking-wider uppercase text-white ${is4x6 ? 'text-sm md:text-base leading-tight' : 'text-xl md:text-2xl leading-none'}`}>
                        {settings.companyName || 'SRI BALAJI BOREWELLS'}
                      </h1>
                      <p className={`font-bold tracking-wide uppercase text-blue-100 mt-0.5 ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>
                        {settings.tagline || 'Borewell Drilling & Water Solutions'}
                      </p>
                      <p className={`text-slate-200 mt-0.5 ${is4x6 ? 'text-[7.5px]' : 'text-[11px]'}`}>
                        {settings.address}, {settings.district}
                      </p>
                      <p className={`font-bold text-white mt-0.5 ${is4x6 ? 'text-[8px]' : 'text-[11px]'}`}>
                        📞 {settings.primaryPhone} {settings.secondaryPhone ? `| ${settings.secondaryPhone}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="inline-block bg-white text-[#1a365d] border border-black font-black uppercase px-2 py-0.5 rounded-sm text-[8.5px] md:text-xs tracking-wider">
                      RE-BOREWELL BILL
                    </div>
                    <div className={`font-mono font-bold text-white mt-1 ${is4x6 ? 'text-[9.5px]' : 'text-sm'}`}>
                      {bill.billNumber}
                    </div>
                  </div>
                </div>

                {/* 2. Customer Section */}
                <div className={`grid grid-cols-2 gap-2 p-2.5 bg-white border-x border-b border-black ${is4x6 ? 'text-[8.5px]' : 'text-xs'} leading-snug`}>
                  <div className="space-y-0.5">
                    <p>
                      <span className="font-bold uppercase text-black">Customer Name: </span>
                      <span className="font-semibold text-black">{bill.customerName}</span>
                    </p>
                    <p>
                      <span className="font-bold uppercase text-black">Phone Number: </span>
                      <span className="font-mono text-black">{bill.customerPhone}</span>
                    </p>
                    <p>
                      <span className="font-bold uppercase text-black">Village / Address: </span>
                      <span className="text-black">{bill.customerAddress}</span>
                    </p>
                  </div>
                  <div className="text-right space-y-0.5">
                    <p>
                      <span className="font-bold uppercase text-black">Bill Date: </span>
                      <span className="font-semibold text-black">{bill.billDate}</span>
                    </p>
                    <p>
                      <span className="font-bold uppercase text-black">Manager Name: </span>
                      <span className="font-semibold text-black">{bill.managerName || bill.createdBy || '—'}</span>
                    </p>
                    <p>
                      <span className="font-bold uppercase text-black">Borewell Code: </span>
                      <span className="font-mono font-semibold text-black">{bill.borewellCode}</span>
                    </p>
                  </div>
                </div>

                {/* 3. Bill Title Strip */}
                <div className={`bg-[#dbeafe] border-x border-b border-black py-1.5 px-3 text-center font-black uppercase tracking-wider text-slate-900 ${is4x6 ? 'text-[9.5px]' : 'text-sm'}`}>
                  RE-BOR - Flushing {reboreFlushingFeet} Ft + Drill {reboreDrillFeet} Ft = {reboreTotalFt} Ft
                </div>

                {/* 4. Bill Table (Columns: Particulars | Qty | Rate | Amount) */}
                <table className="w-full border-collapse border-x border-b border-black text-left">
                  <thead>
                    <tr className={`bg-[#dbeafe] border-b border-black text-black font-bold uppercase tracking-wider ${is4x6 ? 'text-[8.5px]' : 'text-xs'}`}>
                      <th className="border-r border-black p-1.5 md:p-2">Particulars</th>
                      <th className="border-r border-black p-1.5 md:p-2 text-center w-20 md:w-28">Qty</th>
                      <th className="border-r border-black p-1.5 md:p-2 text-right w-20 md:w-28">Rate</th>
                      <th className="p-1.5 md:p-2 text-right w-24 md:w-32">Amount</th>
                    </tr>
                  </thead>
                  <tbody className={`${is4x6 ? 'text-[8px]' : 'text-xs'}`}>
                    {/* Flushing – Old Bore */}
                    <tr className="border-b border-black">
                      <td className="border-r border-black p-1.5 md:p-2 font-semibold text-black">
                        Flushing – Old Bore
                      </td>
                      <td className="border-r border-black p-1.5 md:p-2 text-center font-mono">
                        {reboreFlushingFeet > 0 ? `${reboreFlushingFeet} ft` : '—'}
                      </td>
                      <td className="border-r border-black p-1.5 md:p-2 text-right font-mono">
                        {reboreFlushingRate > 0 ? `₹${reboreFlushingRate}` : '—'}
                      </td>
                      <td className="p-1.5 md:p-2 text-right font-mono font-bold text-black">
                        {reboreFlushingAmount > 0 ? formatINR(reboreFlushingAmount) : '—'}
                      </td>
                    </tr>

                    {/* RI Drill depth slabs */}
                    {drillingSlabRows.map((row, idx) => (
                      <tr key={`slab-${idx}`} className="border-b border-black">
                        <td className="border-r border-black p-1.5 md:p-2 font-medium text-black">
                          RI Drill {row.fromFeet}–{row.toFeet} ft
                        </td>
                        <td className="border-r border-black p-1.5 md:p-2 text-center font-mono">
                          {row.feetInSlab} ft
                        </td>
                        <td className="border-r border-black p-1.5 md:p-2 text-right font-mono">
                          ₹{row.ratePerFoot}
                        </td>
                        <td className="p-1.5 md:p-2 text-right font-mono font-bold text-black">
                          {formatINR(row.amount)}
                        </td>
                      </tr>
                    ))}

                    {/* MS Casing */}
                    <tr className="border-b border-black">
                      <td className="border-r border-black p-1.5 md:p-2 font-medium text-black">
                        MS Casing
                      </td>
                      <td className="border-r border-black p-1.5 md:p-2 text-center font-mono">
                        {bill.calculation.casingQty > 0 ? `${bill.calculation.casingQty} ft` : '—'}
                      </td>
                      <td className="border-r border-black p-1.5 md:p-2 text-right font-mono">
                        {bill.calculation.casingQty > 0 && bill.calculation.casingRate > 0 ? `₹${bill.calculation.casingRate}` : '—'}
                      </td>
                      <td className="p-1.5 md:p-2 text-right font-mono font-bold text-black">
                        {bill.calculation.casingAmount > 0 ? formatINR(bill.calculation.casingAmount) : '—'}
                      </td>
                    </tr>

                    {/* Caller (C) */}
                    <tr className="border-b border-black">
                      <td className="border-r border-black p-1.5 md:p-2 font-medium text-black">
                        Caller (C)
                      </td>
                      <td className="border-r border-black p-1.5 md:p-2 text-center font-mono">
                        {bill.calculation.callerQty > 0 ? `${bill.calculation.callerQty} nos` : '—'}
                      </td>
                      <td className="border-r border-black p-1.5 md:p-2 text-right font-mono">
                        {bill.calculation.callerQty > 0 && bill.calculation.callerRate > 0 ? `₹${bill.calculation.callerRate}` : '—'}
                      </td>
                      <td className="p-1.5 md:p-2 text-right font-mono font-bold text-black">
                        {bill.calculation.callerAmount > 0 ? formatINR(bill.calculation.callerAmount) : '—'}
                      </td>
                    </tr>

                    {/* Welding (W) */}
                    <tr className="border-b border-black">
                      <td className="border-r border-black p-1.5 md:p-2 font-medium text-black">
                        Welding (W)
                      </td>
                      <td className="border-r border-black p-1.5 md:p-2 text-center font-mono">
                        {bill.calculation.weldingQty > 0 ? `${bill.calculation.weldingQty} joints` : '—'}
                      </td>
                      <td className="border-r border-black p-1.5 md:p-2 text-right font-mono">
                        {bill.calculation.weldingQty > 0 && bill.calculation.weldingRate > 0 ? `₹${bill.calculation.weldingRate}` : '—'}
                      </td>
                      <td className="p-1.5 md:p-2 text-right font-mono font-bold text-black">
                        {bill.calculation.weldingAmount > 0 ? formatINR(bill.calculation.weldingAmount) : '—'}
                      </td>
                    </tr>

                    {/* Meals (M) */}
                    <tr className="border-b border-black">
                      <td className="border-r border-black p-1.5 md:p-2 font-medium text-black">
                        Meals (M)
                      </td>
                      <td className="border-r border-black p-1.5 md:p-2 text-center font-mono">
                        {bill.calculation.mealsCharge > 0 ? (bill.calculation.mealsType === 'fixed' ? 'Fixed' : `${bill.calculation.mealsQty} days`) : '—'}
                      </td>
                      <td className="border-r border-black p-1.5 md:p-2 text-right font-mono">
                        {bill.calculation.mealsType !== 'fixed' && bill.calculation.mealsRate ? `₹${bill.calculation.mealsRate}` : '—'}
                      </td>
                      <td className="p-1.5 md:p-2 text-right font-mono font-bold text-black">
                        {bill.calculation.mealsCharge > 0 ? formatINR(bill.calculation.mealsCharge) : '—'}
                      </td>
                    </tr>

                    {/* Transport (T) */}
                    <tr className="border-b border-black">
                      <td className="border-r border-black p-1.5 md:p-2 font-medium text-black">
                        Transport (T)
                      </td>
                      <td className="border-r border-black p-1.5 md:p-2 text-center font-mono">
                        {bill.calculation.transportCharge > 0 ? (bill.calculation.transportType === 'fixed' ? 'Fixed' : `${bill.calculation.transportQty} trips`) : '—'}
                      </td>
                      <td className="border-r border-black p-1.5 md:p-2 text-right font-mono">
                        {bill.calculation.transportType !== 'fixed' && bill.calculation.transportRate ? `₹${bill.calculation.transportRate}` : '—'}
                      </td>
                      <td className="p-1.5 md:p-2 text-right font-mono font-bold text-black">
                        {bill.calculation.transportCharge > 0 ? formatINR(bill.calculation.transportCharge) : '—'}
                      </td>
                    </tr>

                    {/* Other charges */}
                    {reboreOtherCharges.map((other, idx) => (
                      <tr key={`other-${idx}`} className="border-b border-black">
                        <td className="border-r border-black p-1.5 md:p-2 font-medium text-black">
                          {other.description}
                        </td>
                        <td className="border-r border-black p-1.5 md:p-2 text-center font-mono">
                          1
                        </td>
                        <td className="border-r border-black p-1.5 md:p-2 text-right font-mono">
                          ₹{other.amount}
                        </td>
                        <td className="p-1.5 md:p-2 text-right font-mono font-bold text-black">
                          {formatINR(other.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Bottom Summary & Words */}
                <div className="flex flex-col sm:flex-row justify-between items-start gap-4 mt-2.5">
                  <div className={`flex-1 ${is4x6 ? 'text-[8px]' : 'text-xs'} text-slate-700 space-y-1`}>
                    <div>
                      <span className="font-bold text-black">Amount in Words: </span>
                      <span className="italic font-serif">{numberToIndianWords(effectiveGrandTotal)}</span>
                    </div>
                    {bill.notes && (
                      <p className="text-slate-600 italic">
                        * Note: {bill.notes}
                      </p>
                    )}
                  </div>

                  <div className="w-full sm:w-72 border border-black shrink-0">
                    <div className={`flex justify-between items-center px-3 py-1.5 border-b border-black font-bold bg-[#f8fafc] ${is4x6 ? 'text-[8.5px]' : 'text-xs'}`}>
                      <span className="text-black">Total Bill</span>
                      <span className="font-mono text-black">{formatINR(effectiveGrandTotal)}</span>
                    </div>
                    <div className={`flex justify-between items-center px-3 py-1.5 border-b border-black font-bold bg-[#f8fafc] ${is4x6 ? 'text-[8.5px]' : 'text-xs'}`}>
                      <span className="text-black">Less: Advance Paid</span>
                      <span className="font-mono text-emerald-800">{formatINR(bill.amountReceived)}</span>
                    </div>
                    {effectiveWaivedAmount > 0 && (
                      <div className={`flex justify-between items-center px-3 py-1.5 border-b border-black font-bold bg-[#f8fafc] ${is4x6 ? 'text-[8.5px]' : 'text-xs'}`}>
                        <span className="text-black">Less: Waived / Discount</span>
                        <span className="font-mono text-amber-700">{formatINR(effectiveWaivedAmount)}</span>
                      </div>
                    )}
                    <div className={`flex justify-between items-center px-3 py-2 bg-[#dc2626] text-white font-black ${is4x6 ? 'text-[10px]' : 'text-sm'}`}>
                      <span className="uppercase tracking-wider">Balance to Pay</span>
                      <span className="font-mono tracking-tight">{formatINR(effectivePendingBalance)}</span>
                    </div>
                  </div>
                </div>

                {/* Bottom Signatures: PARTY, DRILLER, MANAGER */}
                <div className={`mt-8 pt-6 border-t border-black grid grid-cols-3 gap-4 text-center font-bold text-black ${is4x6 ? 'text-[8.5px]' : 'text-xs'}`}>
                  <div>
                    <div className="h-6 border-b border-black mb-1 mx-2" />
                    <p className="uppercase tracking-wider">PARTY</p>
                  </div>
                  <div>
                    <div className="h-6 border-b border-black mb-1 mx-2" />
                    <p className="uppercase tracking-wider">DRILLER</p>
                  </div>
                  <div>
                    <div className="h-6 border-b border-black mb-1 mx-2" />
                    <p className="uppercase tracking-wider">MANAGER</p>
                  </div>
                </div>
              </div>
            ) : (
              /* Existing Customer & Owner Bill Layout */
              <>
                {/* Header: Sri Balaji Borewells */}
                <div className="border-b-2 border-slate-900 pb-2 mb-2 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Logo 
                      size={is4x6 ? 'print-4x6' : (paperSize === 'A5' ? 'sm' : 'print')} 
                      variant="print" 
                      customLogoUrl="/logo.svg"
                      imageClassName="drop-shadow-sm"
                    />
                    <div>
                      <h1 className={`font-black tracking-tight text-slate-900 ${is4x6 ? 'text-base leading-tight' : 'text-2xl'}`}>
                        Sri Balaji Borewells
                      </h1>
                      <p className={`font-bold tracking-wide uppercase ${colorMode === 'color' ? 'text-red-700' : 'text-slate-700'} ${is4x6 ? 'text-[8.5px]' : 'text-xs'}`}>
                        Borewell Drilling &amp; Water Solutions
                      </p>
                      <p className={`text-slate-600 ${is4x6 ? 'text-[8px]' : 'text-[11px]'}`}>
                        {settings.address}, {settings.district}
                      </p>
                      <p className={`font-bold text-slate-800 ${is4x6 ? 'text-[8.5px]' : 'text-[11px]'}`}>
                        📞 {settings.primaryPhone} {settings.secondaryPhone ? `| ${settings.secondaryPhone}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className={`font-black uppercase inline-block px-2.5 py-1 rounded border-2 ${
                      colorMode === 'color' 
                        ? (isCustomerBill ? 'bg-red-50 text-red-700 border-red-600' : (isOwnerReboreBill ? 'bg-amber-50 text-amber-800 border-amber-600' : 'bg-orange-50 text-orange-800 border-orange-600')) 
                        : 'bg-slate-200 text-black border-slate-900'
                    } ${is4x6 ? 'text-[9px]' : 'text-xs'}`}>
                      {bill.billType === 'CUSTOMER' ? 'CUSTOMER INVOICE' : (isOwnerReboreBill ? 'OWNER RE-BOREWELL STATEMENT' : 'OWNER DRILLING STATEMENT')}
                    </div>
                    <div className={`font-mono font-bold text-slate-900 mt-1 ${is4x6 ? 'text-[10px]' : 'text-sm'}`}>
                      {bill.billNumber}
                    </div>
                    <div className={`text-slate-600 ${is4x6 ? 'text-[8.5px]' : 'text-xs'}`}>
                      Date: <span className="font-semibold text-slate-900">{bill.billDate}</span>
                    </div>
                  </div>
                </div>

                {/* Customer & Borewell Details Card */}
                <div className={`grid grid-cols-2 gap-2 p-2 bg-slate-50 border border-slate-300 rounded mb-2.5 ${is4x6 ? 'text-[8.5px]' : 'text-xs'}`}>
                  <div>
                    <p className="font-bold text-slate-900 uppercase">Customer Details:</p>
                    <p className="font-semibold text-slate-900">{bill.customerName}</p>
                    <p className="text-slate-700">{bill.customerAddress}</p>
                    <p className="text-slate-700 font-mono">Phone: {bill.customerPhone}</p>
                    <p className="text-slate-700 font-semibold mt-1">Manager: {bill.managerName || bill.createdBy || '—'}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-slate-900 uppercase">Borewell Particulars:</p>
                    <p className="font-semibold text-slate-900 font-mono">Borewell ID: {bill.borewellCode}</p>
                    <p className="text-slate-700">Location: {bill.drillingLocation}</p>
                    {isOwnerReboreBill ? (
                      <p className="text-slate-700">
                        Depth: <span className="font-bold text-slate-900">Flushing {reboreFlushingFeet} ft + Drill {reboreDrillFeet} ft = {reboreTotalFt} ft</span>
                      </p>
                    ) : (
                      <p className="text-slate-700">
                        Total Depth: <span className="font-bold text-slate-900">{bill.totalDepth} Feet</span>
                      </p>
                    )}
                    <p className="text-slate-600">Rock: {bill.rockType} | Rig: {bill.machineDetails}</p>
                  </div>
                </div>

                {/* Owner Re-Bore Title Strip */}
                {isOwnerReboreBill && (
                  <div className={`bg-amber-50 border border-amber-300 py-1 px-3 text-center font-bold uppercase tracking-wider text-amber-950 mb-2.5 ${is4x6 ? 'text-[8.5px]' : 'text-xs'}`}>
                    RE-BOR DRILLING STATEMENT – FLUSHING {reboreFlushingFeet} FT + DRILL {reboreDrillFeet} FT = {reboreTotalFt} FT
                  </div>
                )}

                {/* Depth-wise Drilling Table */}
                <div className="mb-2.5">
                  <div className={`font-bold text-slate-900 uppercase tracking-wide border-b border-slate-400 pb-0.5 mb-1 ${is4x6 ? 'text-[8.5px]' : 'text-xs'}`}>
                    1. Depth-Wise Drilling Charges:
                  </div>
                  <table className="w-full border-collapse border border-slate-300 text-left">
                    <thead>
                      <tr className="bg-slate-200 border-b border-slate-300 text-slate-900">
                        <th className={`border-r border-slate-300 p-1 font-bold ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>Depth Slab</th>
                        <th className={`border-r border-slate-300 p-1 text-right font-bold ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>Feet Drilled</th>
                        <th className={`border-r border-slate-300 p-1 text-right font-bold ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>Rate / Ft</th>
                        <th className={`p-1 text-right font-bold ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {drillingSlabRows.map((row, idx) => (
                        <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                          <td className={`border-r border-slate-300 p-1 font-medium ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>
                            {isOwnerReboreBill ? `RI Drill ${row.fromFeet} ft to ${row.toFeet} ft` : `${row.fromFeet} ft to ${row.toFeet} ft`}
                          </td>
                          <td className={`border-r border-slate-300 p-1 text-right font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>
                            {row.feetInSlab} ft
                          </td>
                          <td className={`border-r border-slate-300 p-1 text-right font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>
                            ₹{row.ratePerFoot}
                          </td>
                          <td className={`p-1 text-right font-bold font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>
                            {formatINR(row.amount)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-slate-100 font-bold border-t border-slate-400">
                        <td colSpan={3} className={`p-1 text-right border-r border-slate-300 ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>
                          {isOwnerReboreBill && reboreFlushingFeet > 0
                            ? `Total Drilling Depth Charges (${reboreDrillFeet} ft drilled: ${reboreFlushingFeet}–${reboreTotalFt} ft):`
                            : `Total Drilling Depth Charges (${bill.totalDepth} ft):`}
                        </td>
                        <td className={`p-1 text-right font-mono text-slate-900 ${is4x6 ? 'text-[8.5px]' : 'text-xs'}`}>
                          {formatINR(bill.calculation.drillingSubtotal)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Additional Charges Table */}
                {((isCustomerBill && (bill.calculation.casingAmount > 0 || bill.calculation.callerAmount > 0 || bill.calculation.weldingAmount > 0 || bill.calculation.mealsCharge > 0 || bill.calculation.transportCharge > 0 || (bill.calculation.otherCharges && bill.calculation.otherCharges.length > 0))) ||
                  (isAnyOwner && (bill.calculation.casingAmount > 0 || bill.calculation.weldingAmount > 0 || bill.calculation.transportCharge > 0 || (bill.calculation.otherCharges && bill.calculation.otherCharges.length > 0)))) && (
                  <div className="mb-2.5">
                    <div className={`font-bold text-slate-900 uppercase tracking-wide border-b border-slate-400 pb-0.5 mb-1 ${is4x6 ? 'text-[8.5px]' : 'text-xs'}`}>
                      2. Materials, Casing &amp; Additional Charges:
                    </div>
                    <table className="w-full border-collapse border border-slate-300 text-left">
                      <thead>
                        <tr className="bg-slate-200 border-b border-slate-300 text-slate-900">
                          <th className={`border-r border-slate-300 p-1 font-bold ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>Particulars</th>
                          <th className={`border-r border-slate-300 p-1 text-center font-bold ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>Qty / Unit</th>
                          <th className={`border-r border-slate-300 p-1 text-right font-bold ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>Rate (₹)</th>
                          <th className={`p-1 text-right font-bold ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>Amount (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {bill.calculation.casingAmount > 0 && (
                          <tr>
                            <td className={`border-r border-slate-300 p-1 font-medium ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>MS Heavy Casing Pipe</td>
                            <td className={`border-r border-slate-300 p-1 text-center font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{bill.calculation.casingQty} ft</td>
                            <td className={`border-r border-slate-300 p-1 text-right font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>₹{bill.calculation.casingRate}</td>
                            <td className={`p-1 text-right font-bold font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{formatINR(bill.calculation.casingAmount)}</td>
                          </tr>
                        )}
                        {isCustomerBill && bill.calculation.callerAmount > 0 && (
                          <tr>
                            <td className={`border-r border-slate-300 p-1 font-medium ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>Caller</td>
                            <td className={`border-r border-slate-300 p-1 text-center font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{bill.calculation.callerQty} nos</td>
                            <td className={`border-r border-slate-300 p-1 text-right font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>₹{bill.calculation.callerRate}</td>
                            <td className={`p-1 text-right font-bold font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{formatINR(bill.calculation.callerAmount)}</td>
                          </tr>
                        )}
                        {bill.calculation.weldingAmount > 0 && (
                          <tr>
                            <td className={`border-r border-slate-300 p-1 font-medium ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>Joint Welding Charges</td>
                            <td className={`border-r border-slate-300 p-1 text-center font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{bill.calculation.weldingQty} joints</td>
                            <td className={`border-r border-slate-300 p-1 text-right font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{bill.calculation.weldingRate ? `₹${bill.calculation.weldingRate}` : '-'}</td>
                            <td className={`p-1 text-right font-bold font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{formatINR(bill.calculation.weldingAmount)}</td>
                          </tr>
                        )}
                        {isCustomerBill && bill.calculation.mealsCharge > 0 && (
                          <tr>
                            <td className={`border-r border-slate-300 p-1 font-medium ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>Crew Meals &amp; Refreshments</td>
                            <td className={`border-r border-slate-300 p-1 text-center ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{bill.calculation.mealsType === 'fixed' ? 'Fixed' : `${bill.calculation.mealsQty} days`}</td>
                            <td className={`border-r border-slate-300 p-1 text-right font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>-</td>
                            <td className={`p-1 text-right font-bold font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{formatINR(bill.calculation.mealsCharge)}</td>
                          </tr>
                        )}
                        {bill.calculation.transportCharge > 0 && (
                          <tr>
                            <td className={`border-r border-slate-300 p-1 font-medium ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>Vehicle Rig Transport</td>
                            <td className={`border-r border-slate-300 p-1 text-center font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{bill.calculation.transportQty ? `${bill.calculation.transportQty} trips` : (bill.calculation.transportType === 'fixed' ? 'Fixed' : '1 trip')}</td>
                            <td className={`border-r border-slate-300 p-1 text-right font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{bill.calculation.transportRate ? `₹${bill.calculation.transportRate}` : '-'}</td>
                            <td className={`p-1 text-right font-bold font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{formatINR(bill.calculation.transportCharge)}</td>
                          </tr>
                        )}
                        {bill.calculation.otherCharges?.map((other, idx) => {
                          const match = other.description.match(/^(.*?)\s*\(([\d.]+)\s*([a-zA-Z\s]+)?\s*@\s*₹?([\d.]+)(?:\/[a-zA-Z]+)?\)$/);
                          const name = match ? match[1].trim() : other.description;
                          const qty = match ? `${match[2]} ${match[3] ? match[3].trim() : ''}`.trim() : '1';
                          const rate = match ? `₹${match[4].trim()}` : (other.amount > 0 ? `₹${other.amount}` : '-');
                          return (
                            <tr key={idx}>
                              <td className={`border-r border-slate-300 p-1 font-medium ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{name}</td>
                              <td className={`border-r border-slate-300 p-1 text-center font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{qty}</td>
                              <td className={`border-r border-slate-300 p-1 text-right font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{rate}</td>
                              <td className={`p-1 text-right font-bold font-mono ${is4x6 ? 'text-[8px]' : 'text-xs'}`}>{formatINR(other.amount)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Total, Paid, and Pending Summary Box */}
                <div className="border-2 border-slate-900 rounded p-2 mb-2 bg-slate-50">
                  <div className="grid grid-cols-3 gap-2 text-center divide-x divide-slate-300">
                    <div>
                      <div className={`text-slate-600 font-bold uppercase ${is4x6 ? 'text-[7.5px]' : 'text-[10px]'}`}>
                        {isAnyOwner ? 'Drilling Expenses' : 'Grand Total Amount'}
                      </div>
                      <div className={`font-black font-mono text-slate-900 ${is4x6 ? 'text-xs' : 'text-base'}`}>
                        {formatINR(bill.calculation.drillingSubtotal)}
                      </div>
                    </div>
                    {isAnyOwner ? (
                      <>
                        <div>
                          <div className={`text-slate-600 font-bold uppercase ${is4x6 ? 'text-[7.5px]' : 'text-[10px]'}`}>
                            Materials &amp; Charges
                          </div>
                          <div className={`font-black font-mono text-slate-900 ${is4x6 ? 'text-xs' : 'text-base'}`}>
                            {formatINR(bill.grandTotal - bill.calculation.drillingSubtotal)}
                          </div>
                        </div>
                        <div>
                          <div className={`text-purple-700 font-bold uppercase ${is4x6 ? 'text-[7.5px]' : 'text-[10px]'}`}>
                            Owner Total Expenses
                          </div>
                          <div className={`font-black font-mono text-purple-900 ${is4x6 ? 'text-xs' : 'text-base'}`}>
                            {formatINR(bill.grandTotal)}
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <div className={`text-slate-600 font-bold uppercase ${is4x6 ? 'text-[7.5px]' : 'text-[10px]'}`}>
                            Amount Received
                          </div>
                          <div className={`font-black font-mono text-emerald-700 ${is4x6 ? 'text-xs' : 'text-base'}`}>
                            {formatINR(bill.amountReceived)}
                          </div>
                        </div>
                        <div>
                          <div className={`text-slate-600 font-bold uppercase ${is4x6 ? 'text-[7.5px]' : 'text-[10px]'}`}>
                            Balance Pending
                          </div>
                          <div className={`font-black font-mono ${bill.pendingBalance > 0 ? 'text-red-700' : 'text-slate-900'} ${is4x6 ? 'text-xs' : 'text-base'}`}>
                            {formatINR(bill.pendingBalance)}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Waived / Discount row if applicable */}
                  {effectiveWaivedAmount > 0 && !isAnyOwner && (
                    <div className={`mt-1.5 pt-1.5 border-t border-slate-200 flex justify-between items-center text-slate-800 font-bold ${is4x6 ? 'text-[8px]' : 'text-[11px]'}`}>
                      <span>Waived / Discount Amount:</span>
                      <span className="font-mono text-amber-800">{formatINR(effectiveWaivedAmount)}</span>
                    </div>
                  )}

                  {/* Amount in Words */}
                  <div className={`mt-1.5 pt-1.5 border-t border-slate-200 text-slate-700 italic font-serif ${is4x6 ? 'text-[8px]' : 'text-[11px]'}`}>
                    <span className="font-sans font-bold not-italic">Amount in Words: </span>
                    {numberToIndianWords(bill.grandTotal)}
                  </div>
                </div>

                {/* Internal Remarks on Owner Bill */}
                {isAnyOwner && bill.internalRemarks && (
                  <div className="mb-2 p-1.5 bg-yellow-50 border border-yellow-300 rounded text-[9px] text-yellow-900">
                    <span className="font-bold">Internal Statement Notes: </span>
                    {bill.internalRemarks}
                  </div>
                )}

                {/* Notes / Terms */}
                {bill.notes && (
                  <p className={`text-slate-500 mb-2 italic ${is4x6 ? 'text-[7.5px]' : 'text-[10px]'}`}>
                    * {bill.notes}
                  </p>
                )}

                {/* Signatures Section */}
                <div className={`pt-3 border-t border-slate-300 grid ${isAnyOwner ? 'grid-cols-3' : 'grid-cols-2'} gap-2 text-center text-slate-800 ${is4x6 ? 'text-[8px]' : 'text-xs'} mt-auto`}>
                  <div>
                    <div className="h-7 border-b border-dashed border-slate-400 mb-1" />
                    <p className="font-bold">Party / Customer Signature</p>
                    <p className="text-[8px] text-slate-500">({bill.customerName})</p>
                  </div>
                  {isAnyOwner && (
                    <div>
                      <div className="h-7 border-b border-dashed border-slate-400 mb-1" />
                      <p className="font-bold">Driller / Operator Signature</p>
                      <p className="text-[8px] text-slate-500">({bill.drillerName || 'Manjunath Swamy'})</p>
                    </div>
                  )}
                  <div>
                    <div className="h-7 border-b border-dashed border-slate-400 mb-1" />
                    <p className="font-bold">For Sri Balaji Borewells</p>
                    <p className="text-[8px] text-slate-500">({isAnyOwner ? 'Manager / Owner' : 'Authorized Signatory'})</p>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
