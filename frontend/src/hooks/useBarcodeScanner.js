import { useState, useEffect, useRef, useCallback } from 'react';
import api from '../axios.js';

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
  onScanRef.current = onScan;
  const endpointRef = useRef(endpoint);
  endpointRef.current = endpoint;

  const fetchProductByBarcode = useCallback(async (barcode) => {
    try {
      const url = endpointRef.current.replace('{barcode}', encodeURIComponent(barcode));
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
    }
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;

    const isTypingInField = (target) => {
      if (!target) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
    };

    const handleKeyDown = (e) => {
      // Don't hijack normal typing/Enter inside search boxes, quantity
      // fields, manual barcode inputs, etc. A real hardware scanner does not
      // focus an input field before firing its keystrokes, so this is safe.
      if (isTypingInField(e.target)) return;

      const now = Date.now();
      const timeDiff = now - lastKeyTime.current;

      if (timeDiff > 100 && bufferRef.current.length > 0) {
        bufferRef.current = '';
      }
      lastKeyTime.current = now;

      if (e.key === 'Enter' && bufferRef.current.length > 0) {
        setScanning(true);
        fetchProductByBarcode(bufferRef.current).finally(() => {
          setScanning(false);
        });
        bufferRef.current = '';
      } else if (e.key.length === 1) {
        bufferRef.current += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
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
