import * as XLSX from 'xlsx';

/**
 * Parser file Excel (.xlsx, .xls, .csv) di browser secara fleksibel
 * Mendeteksi header dan baris data otomatis baik untuk Gudang maupun Penjualan.
 */
export const readExcelFile = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const buffer = e.target.result;
        const workbook = XLSX.read(buffer, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];

        // Konversi ke array of arrays untuk mendeteksi header secara cerdas
        const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

        if (!rows || rows.length === 0) {
          throw new Error('File Excel kosong.');
        }

        // Cari baris yang merupakan header
        let headerRowIndex = 0;
        for (let i = 0; i < Math.min(rows.length, 15); i++) {
          const row = rows[i] || [];
          const text = row.map((cell) => String(cell || '').toUpperCase()).join(' ');
          if (
            text.includes('KODE') ||
            text.includes('NAMA') ||
            text.includes('CUSTOMER') ||
            text.includes('ITEM') ||
            text.includes('INVOICE')
          ) {
            headerRowIndex = i;
            break;
          }
        }

        const rawHeaders = rows[headerRowIndex] || [];
        const cleanHeaders = rawHeaders.map((h) =>
          String(h || '').trim()
        );

        // Ambil data setelah baris header
        const dataRows = [];
        for (let i = headerRowIndex + 1; i < rows.length; i++) {
          const row = rows[i];
          if (!row || row.length === 0) continue;

          // Buat objek dari header
          const item = {};
          let hasContent = false;

          cleanHeaders.forEach((header, colIndex) => {
            if (!header) return;
            const rawVal = row[colIndex];
            // Bersihkan string dari spasi berlebih (termasuk 30 spasi kosong dari file cabang)
            const val = typeof rawVal === 'string' ? rawVal.trim() : rawVal;
            if (val !== undefined && val !== null && val !== '') {
              hasContent = true;
              item[header] = val;
            } else {
              item[header] = '';
            }
          });

          // Cek kode dan nama barang untuk memfilter baris kosong atau subtotal
          const rawKode = String(
            item['KODE'] || item['Kode'] || item['Item No.'] || item['Item No'] || item['itemNo'] || ''
          ).trim();
          const rawNama = String(
            item['NAMA'] || item['Nama'] || item['Nama Barang'] || item['Item Desc.'] || item['Item Desc'] || item['itemDesc'] || ''
          ).trim();

          const isSubtotalOrHeader =
            (rawKode.toUpperCase() === 'JUMLAH' || rawKode.toUpperCase() === 'SCHOOL' || rawKode === '') &&
            !rawNama;

          // Jika file memiliki kolom NAMA atau Item Desc, pastikan baris memiliki nama barang agar tidak muncul baris kosong
          const hasNamaHeader = cleanHeaders.some((h) =>
            /^(nama|nama barang|item desc|deskripsi)/i.test(h)
          );
          const isValidRow = hasNamaHeader ? Boolean(rawNama) : Boolean(rawKode || rawNama);

          if (hasContent && !isSubtotalOrHeader && isValidRow) {
            dataRows.push(item);
          }
        }

        resolve({
          fileName: file.name,
          totalRows: dataRows.length,
          headers: cleanHeaders.filter(Boolean),
          rows: dataRows,
          rawRows: rows,
        });
      } catch (err) {
        reject(err);
      }
    };

    reader.onerror = (err) => reject(err);
    reader.readAsArrayBuffer(file);
  });
};

const fitWorksheetColumns = (worksheet, rows) => {
  if (!Array.isArray(rows) || rows.length === 0) return;
  const headers = Object.keys(rows[0] || {});
  worksheet['!cols'] = headers.map((header) => {
    let maxLen = header.length;
    rows.forEach((row) => {
      const val = row?.[header];
      const len = val === undefined || val === null ? 0 : String(val).length;
      if (len > maxLen) maxLen = len;
    });
    return { wch: Math.min(42, Math.max(10, maxLen + 3)) };
  });
};

const sanitizeSheetName = (name) => {
  const cleaned = String(name || 'Sheet1')
    .replace(/[[\]:*?/\\]/g, ' ')
    .trim();
  return (cleaned || 'Sheet1').slice(0, 31);
};

/**
 * Ekspor data JSON array ke file Excel (.xlsx) langsung di browser
 */
export const exportToExcel = (data, fileName = 'Data_KIKY.xlsx', sheetName = 'Sheet1') => {
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('Data yang akan diekspor kosong.');
  }

  const worksheet = XLSX.utils.json_to_sheet(data);
  fitWorksheetColumns(worksheet, data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sanitizeSheetName(sheetName));
  XLSX.writeFile(workbook, fileName);
};

/**
 * Ekspor beberapa sheet sekaligus ke dalam satu file Excel (.xlsx)
 */
export const exportMultiSheetExcel = (sheets, fileName = 'Data_KIKY.xlsx') => {
  const validSheets = Array.isArray(sheets)
    ? sheets.filter((sheet) => Array.isArray(sheet?.data) && sheet.data.length > 0)
    : [];
  if (validSheets.length === 0) {
    throw new Error('Tidak ada data yang dapat diekspor ke Excel.');
  }

  const workbook = XLSX.utils.book_new();
  validSheets.forEach((sheet, idx) => {
    const worksheet = XLSX.utils.json_to_sheet(sheet.data);
    fitWorksheetColumns(worksheet, sheet.data);
    const sheetName = sanitizeSheetName(sheet.name || `Sheet${idx + 1}`);
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  });
  XLSX.writeFile(workbook, fileName);
};

const postExcelJson = async (endpoint, bodyObj, authToken, fallbackErrorMessage) => {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify(bodyObj),
  });

  const rawText = await response.text();
  let payload = {};
  try {
    payload = JSON.parse(rawText);
  } catch {
    const jsonStart = rawText.indexOf('{');
    const jsonEnd = rawText.lastIndexOf('}');
    if (jsonStart >= 0 && jsonEnd > jsonStart) {
      try {
        payload = JSON.parse(rawText.slice(jsonStart, jsonEnd + 1));
      } catch {
        payload = {};
      }
    }
  }

  if (!response.ok || !payload?.status) {
    const validationMsg = payload?.errors
      ? Object.values(payload.errors).flat()[0]
      : null;
    const rawSnippet = rawText
      ? rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180)
      : '';
    if (!validationMsg && !payload?.error && !payload?.message) {
      console.error('Respons server import non-JSON:', response.status, rawText.slice(0, 500));
    }
    throw new Error(
      validationMsg ||
        payload?.error ||
        payload?.message ||
        (rawSnippet ? `${fallbackErrorMessage} (HTTP ${response.status}: ${rawSnippet})` : `${fallbackErrorMessage} (HTTP ${response.status})`)
    );
  }

  return payload;
};

/**
 * Mengunggah file Excel ke backend sebagai JSON base64 (otomatis dipecah <= 8 KB per chunk)
 * agar tetap di bawah batas buffer POST PHP CLI server tanpa membutuhkan upload_tmp_dir.
 */
export const uploadExcelFile = async (endpoint, file, authToken, fallbackErrorMessage = 'Gagal mengimpor file Excel ke server.') => {
  const fileBase64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file Excel dari perangkat.'));
    reader.readAsDataURL(file);
  });

  const CHUNK_CHAR_SIZE = 8000;
  if (fileBase64.length <= CHUNK_CHAR_SIZE) {
    return postExcelJson(
      endpoint,
      { file_name: file.name, file_base64: fileBase64 },
      authToken,
      fallbackErrorMessage
    );
  }

  const uploadId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const totalChunks = Math.ceil(fileBase64.length / CHUNK_CHAR_SIZE);
  let lastPayload = null;

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
    const chunkData = fileBase64.slice(
      chunkIndex * CHUNK_CHAR_SIZE,
      (chunkIndex + 1) * CHUNK_CHAR_SIZE
    );
    lastPayload = await postExcelJson(
      endpoint,
      {
        file_name: file.name,
        upload_id: uploadId,
        chunk_index: chunkIndex,
        total_chunks: totalChunks,
        chunk_data: chunkData,
      },
      authToken,
      fallbackErrorMessage
    );
  }

  return lastPayload;
};
