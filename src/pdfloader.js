// Ładowanie pdf.js tylko w przeglądarce/aplikacji. Pracownik leży w paczce jako .js (poprawny typ MIME w WebView Androida) — bez sieci.
import * as pdfjs from 'pdfjs-dist/build/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdfjs/pdf.worker.min.js', document.baseURI).href;
export default pdfjs;
