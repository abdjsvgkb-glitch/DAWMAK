/** Normalize scanner output (including GS1 AIM identifiers and separators). */
export function normalizeBarcode(value) {
  let code = String(value ?? '').trim()
  if (!code) return ''
  code = code.replace(/^\](?:C1|d2|Q3|E0)/i, '')
  code = code.replace(/[\x1d\x1e\x1f]/g, '')
  const gs1 = code.match(/(?:^|[^0-9])01(\d{14})(?=$|[^0-9])/)
  if (gs1) return gs1[1]
  if (/^01\d{14}/.test(code) && code.length >= 16) return code.slice(2, 16)
  return code
}
