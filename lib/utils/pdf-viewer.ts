import { NextResponse } from "next/server";

export function createPdfViewerResponse(rawPdfUrl: string, filename: string): NextResponse {
    const safeFilename = filename
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/'/g, "&#39;")
        .replace(/"/g, "&quot;");
    const safeUrl = JSON.stringify(rawPdfUrl); // JSON.stringify adds quotes and escapes

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=yes">
  <title>${safeFilename}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: #525659; min-height: 100vh; display: flex; flex-direction: column; align-items: center; padding: 12px 0; }
    #loading { color: #fff; font-family: sans-serif; font-size: 14px; padding: 40px; }
    #error { color: #ff6b6b; font-family: sans-serif; font-size: 14px; padding: 20px; text-align: center; }
    canvas { display: block; max-width: 100%; margin: 6px auto; box-shadow: 0 2px 8px rgba(0,0,0,0.4); background: #fff; }
  </style>
</head>
<body>
  <div id="loading">Loading document…</div>
  <div id="error" style="display:none"></div>
  <div id="pages"></div>

  <script type="module">
    import * as pdfjsLib from '/pdfjs/pdf.min.mjs';
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';

    var pdfUrl = ${safeUrl};
    var loadingEl = document.getElementById('loading');
    var errorEl = document.getElementById('error');
    var pagesEl = document.getElementById('pages');

    if (!pdfUrl || typeof pdfUrl !== 'string') {
      loadingEl.style.display = 'none';
      errorEl.style.display = 'block';
      errorEl.textContent = 'Invalid document URL. Please try again.';
      console.error('PDF load error: missing or invalid pdfUrl', pdfUrl);
      return;
    }

    pdfjsLib.getDocument({ url: pdfUrl }).promise.then(function(pdf) {
      loadingEl.style.display = 'none';
      var scale = Math.min(1.5, (window.innerWidth - 24) / 595);

      function renderPage(num) {
        pdf.getPage(num).then(function(page) {
          var viewport = page.getViewport({ scale: scale });
          var canvas = document.createElement('canvas');
          var ctx = canvas.getContext('2d');
          canvas.height = viewport.height;
          canvas.width = viewport.width;
          pagesEl.appendChild(canvas);
          page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function() {
            if (num < pdf.numPages) renderPage(num + 1);
          });
        });
      }

      renderPage(1);
    }).catch(function(err) {
      loadingEl.style.display = 'none';
      errorEl.style.display = 'block';
      errorEl.textContent = 'Failed to load document. Please try again.';
      console.error('PDF load error:', err);
    });
  </script>
</body>
</html>`;

    return new NextResponse(html, {
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
        },
    });
}
