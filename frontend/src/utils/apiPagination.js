/**
 * Mengambil seluruh halaman endpoint Laravel paginated secara cepat:
 * - Halaman 1 diambil terlebih dahulu agar `last_page` diketahui.
 * - Halaman 2..N diambil paralel per batch (default 4 request bersamaan).
 * - Jika `onProgress` diberikan, dipanggil setelah halaman 1 dan tiap batch selesai
 *   dengan array baris terurut dari halaman 1 sampai halaman yang sudah terkumpul.
 */
export async function fetchAllPages(url, token, options = {}) {
  const {
    signal,
    perPage = 100,
    concurrency = 4,
    onProgress,
  } = options;

  const headers = {
    Accept: 'application/json',
    Authorization: `Bearer ${token}`,
  };

  const buildUrl = (page) => {
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}per_page=${perPage}&page=${page}`;
  };

  const fetchSinglePage = async (page) => {
    const response = await fetch(buildUrl(page), { headers, signal });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload?.status) {
      throw new Error(payload?.message || `Gagal memuat data (HTTP ${response.status}).`);
    }
    const pageData = payload.data;
    const rows = Array.isArray(pageData?.data)
      ? pageData.data
      : Array.isArray(pageData)
        ? pageData
        : [];
    const lastPage = Number(pageData?.last_page) || 1;
    return { rows, lastPage };
  };

  const first = await fetchSinglePage(1);
  const pages = new Array(first.lastPage);
  pages[0] = first.rows;

  const flattenLoaded = () => pages.filter(Boolean).flat();

  if (typeof onProgress === 'function') {
    onProgress(flattenLoaded(), {
      loadedPages: 1,
      lastPage: first.lastPage,
      isComplete: first.lastPage <= 1,
    });
  }

  if (first.lastPage > 1) {
    let loadedPages = 1;
    for (let start = 2; start <= first.lastPage; start += concurrency) {
      const end = Math.min(start + concurrency - 1, first.lastPage);
      const batchPages = [];
      for (let page = start; page <= end; page += 1) {
        batchPages.push(page);
      }

      const results = await Promise.all(
        batchPages.map(async (page) => {
          const result = await fetchSinglePage(page);
          return { page, rows: result.rows };
        })
      );

      for (const item of results) {
        pages[item.page - 1] = item.rows;
      }
      loadedPages += results.length;

      if (typeof onProgress === 'function') {
        onProgress(flattenLoaded(), {
          loadedPages,
          lastPage: first.lastPage,
          isComplete: loadedPages >= first.lastPage,
        });
      }
    }
  }

  return flattenLoaded();
}
