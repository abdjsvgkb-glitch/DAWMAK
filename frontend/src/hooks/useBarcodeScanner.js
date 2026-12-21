import { useState, useEffect, useRef, useCallback } from 'react';
import api from '../axios.js';
import { normalizeBarcode } from '../utils/barcode.js';

/**
 * useBarcodeScanner
 *
 * Listens for physical/keyboard-wedge barcode scanner input (fast keystrokes
 * followed by Enter) and resolves the scanned barcode against a product.
 *
 * IMPORTANT: `onScan` receives the RESOLVED DATA from the endpoint (product /
 * batch object, or null if not found) - never the raw barcode string.
 *
 * @param {function} onScan - callback invoked with the fetched product/batch
 *   data (or null when not found).
 * @param {object} options
 * @param {string} options.endpoint - API path template, `{barcode}` gets
 *   replaced with the scanned code. Defaults to the general product lookup.
 * @param {boolean} options.enabled - set to false to temporarily disable the
 *   global keyboard listener.
 */
export function useBarcodeScanner(onScan, options = {}) {
  const { endpoint = '/products/by-barcode/{barcode}', enabled = true } = options;

  const [scanning, setScanning] = useState(false);
  const bufferRef = useRef('');
  const lastKeyTime = useRef(Date.now());
  const onScanRef = useRef(onScan);
  const requestInFlight = useRef(false);
  onScanRef.current = onScan;
  const endpointRef = useRef(endpoint);
  endpointRef.current = endpoint;

  const fetchProductByBarcode = useCallback(async (barcode) => {
    let acquired = false;
    try {
      const normalized = normalizeBarcode(barcode);
      if (!normalized || requestInFlight.current) return null;
      requestInFlight.current = true;
      acquired = true;
      const url = endpointRef.current.replace('{barcode}', encodeURIComponent(normalized));
      const response = await api.get(url);
      if (onScanRef.current) {
        onScanRef.current(response.data);
      }
      return response.data;
    } catch (err) {
      console.error('Product not found', err);
      if (onScanRef.current) {
        onScanRef.current(null);
      }
      return null;
    } finally {
      if (acquired) requestInFlight.current = false;
    }
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;

    const isTypingInField = (target) => {
      if (!target) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable || target.getAttribute?.('role') === 'combobox';
    };

    const handleKeyDown = (e) => {
      // Don't hijack normal typing/Enter inside search boxes, quantity
      // fields, manual barcode inputs, etc. A real hardware scanner does not
      // focus an input field before firing its keystrokes, so this is safe.
      if (isTypingInField(e.target) || e.ctrlKey || e.metaKey || e.altKey) {
        bufferRef.current = '';
        return;
      }

      const now = Date.now();
      const timeDiff = now - lastKeyTime.current;

      if (timeDiff > 100 && bufferRef.current.length > 0) {
        bufferRef.current = '';
      }
      lastKeyTime.current = now;

      if (e.key === 'Enter' && bufferRef.current.length > 0) {
        const barcode = normalizeBarcode(bufferRef.current);
        bufferRef.current = '';
        if (barcode.length < 4 || requestInFlight.current) return;
        setScanning(true);
        fetchProductByBarcode(barcode).finally(() => {
          setScanning(false);
        });
      } else if (e.key.length === 1) {
        bufferRef.current += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    const clearBuffer = () => { bufferRef.current = ''; };
    window.addEventListener('blur', clearBuffer);
    document.addEventListener('visibilitychange', clearBuffer);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('blur', clearBuffer);
      document.removeEventListener('visibilitychange', clearBuffer);
    };
  }, [fetchProductByBarcode, enabled]);

  return {
    scanning,
    fetchProductByBarcode,
    manualScan: (barcode) => {
      setScanning(true);
      return fetchProductByBarcode(barcode).finally(() => {
        setScanning(false);
      });
    }
  };
}
