
import { useEffect, useRef, useState } from "react";
import Chart from "chart.js/auto";
import type { Chart as ChartInstance } from "chart.js";

import type { DashboardLanguage } from "../dashboard/components/DashboardSidebar";
import "./ReportsPage.css";

interface ReportsSummary {
  generatedAt: string;
  flightPerformance: {
    arrived: number;
    ongoing: number;
    delayed: number;
    cancelled: number;
    total: number;
  };
  personnelFatigue: {
    rested: number;
    warning: number;
    critical: number;
    total: number;
  };
  topRoutes: {
    route: string;
    count: number;
  }[];
}

interface ReportsPageProps {
  language: DashboardLanguage;
}

const translations = {
  tr: {
    pdfDownload: "PDF Olarak İndir",
    pdfPreparing: "PDF hazırlanıyor...",
    flightPerformance: "Uçuş Performans Analizi",
    fatigueDistribution: "Personel Yorgunluk Dağılımı",
    topRoutes: "En Çok Uçulan İlk 5 Rota",
    arrived: "Tamamlanan",
    ongoing: "Devam Eden",
    delayed: "Gecikmeli",
    cancelled: "İptal Edilen",
    rested: "Dinlenmiş (0–49)",
    warning: "Dikkat Edilmeli (50–79)",
    critical: "Kritik Yorgun (80+)",
    personnelCount: "Personel Sayısı",
    routeFlights: "Uçuş",
    noRouteData: "Henüz rota verisi bulunmuyor.",
    loading: "Rapor verileri yükleniyor...",
    loadError: "Rapor verileri yüklenemedi.",
    retry: "Tekrar Dene",
    generatedAt: "Son güncelleme",
    pdfFailed: "PDF oluşturulamadı. Lütfen tekrar deneyin.",
    reportTitle: "Operasyon Raporu",
    rank: "Sıra",
    route: "Rota",
  },
  en: {
    pdfDownload: "Download as PDF",
    pdfPreparing: "Preparing PDF...",
    flightPerformance: "Flight Performance Analysis",
    fatigueDistribution: "Personnel Fatigue Distribution",
    topRoutes: "Top 5 Most Flown Routes",
    arrived: "Arrived",
    ongoing: "Ongoing",
    delayed: "Delayed",
    cancelled: "Cancelled",
    rested: "Rested (0–49)",
    warning: "Needs Attention (50–79)",
    critical: "Critical Fatigue (80+)",
    personnelCount: "Number of Personnel",
    routeFlights: "Flights",
    noRouteData: "No route data is available yet.",
    loading: "Loading report data...",
    loadError: "Could not load report data.",
    retry: "Try Again",
    generatedAt: "Last updated",
    pdfFailed: "Could not generate the PDF. Please try again.",
    reportTitle: "Operations Report",
    rank: "Rank",
    route: "Route",
  },
};

function getLocalDateTime(): string {
  const now = new Date();

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");

  return `${year}-${month}-${day}_${hours}-${minutes}`;
}

function waitForLayout(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
}

function ReportsPage({ language }: ReportsPageProps) {
  const t = translations[language];

  const pdfExportRef = useRef<HTMLDivElement>(null);
  const performanceCanvasRef = useRef<HTMLCanvasElement>(null);
  const fatigueCanvasRef = useRef<HTMLCanvasElement>(null);

  const performanceChartRef = useRef<ChartInstance | null>(null);
  const fatigueChartRef = useRef<ChartInstance | null>(null);

  const [summary, setSummary] = useState<ReportsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  // Load report data from the API.
  useEffect(() => {
    const controller = new AbortController();

    async function loadReports() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch("/api/reports/summary", {
          credentials: "include",
          signal: controller.signal,
        });

        const result = await response.json().catch(() => null);

        if (!response.ok) {
          throw new Error(
            result?.error?.message ??
              `Request failed: ${response.status}`,
          );
        }

        setSummary(result as ReportsSummary);
      } catch (requestError) {
        if (controller.signal.aborted) return;

        setSummary(null);
        setError(
          requestError instanceof Error
            ? requestError.message
            : t.loadError,
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadReports();

    return () => controller.abort();
  }, [retryKey, t.loadError]);

  // Create the charts.
  useEffect(() => {
    if (!summary) return;

    const performanceCanvas = performanceCanvasRef.current;
    const fatigueCanvas = fatigueCanvasRef.current;

    if (!performanceCanvas || !fatigueCanvas) return;

    performanceChartRef.current?.destroy();
    fatigueChartRef.current?.destroy();

    performanceChartRef.current = new Chart(performanceCanvas, {
      type: "doughnut",
      data: {
        labels: [
          t.arrived,
          t.ongoing,
          t.delayed,
          t.cancelled,
        ],
        datasets: [
          {
            data: [
              summary.flightPerformance.arrived,
              summary.flightPerformance.ongoing,
              summary.flightPerformance.delayed,
              summary.flightPerformance.cancelled,
            ],
            backgroundColor: [
              "#10b981",
              "#64748b",
              "#f59e0b",
              "#ef4444",
            ],
            borderColor: "#ffffff",
            borderWidth: 2,
            hoverOffset: 5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              padding: 16,
              usePointStyle: true,
            },
          },
        },
      },
    });

    fatigueChartRef.current = new Chart(fatigueCanvas, {
      type: "bar",
      data: {
        labels: [
          t.rested,
          t.warning,
          t.critical,
        ],
        datasets: [
          {
            label: t.personnelCount,
            data: [
              summary.personnelFatigue.rested,
              summary.personnelFatigue.warning,
              summary.personnelFatigue.critical,
            ],
            backgroundColor: [
              "rgba(16, 185, 129, 0.7)",
              "rgba(245, 158, 11, 0.7)",
              "rgba(239, 68, 68, 0.7)",
            ],
            borderColor: [
              "#10b981",
              "#f59e0b",
              "#ef4444",
            ],
            borderWidth: 1,
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: false,
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              stepSize: 1,
              precision: 0,
            },
          },
          x: {
            grid: {
              display: false,
            },
          },
        },
      },
    });

    return () => {
      performanceChartRef.current?.destroy();
      fatigueChartRef.current?.destroy();

      performanceChartRef.current = null;
      fatigueChartRef.current = null;
    };
  }, [summary, t]);



  // Export the report without changing the visible dashboard layout.
  async function downloadPDF() {
    const element = pdfExportRef.current;

    if (!element || exporting || !summary) return;

    setExporting(true);

    let exportHost: HTMLDivElement | null = null;

    try {
      // Load PDF dependencies only when requested.
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);

      // Create an isolated, off-screen copy of the report.
      exportHost = document.createElement("div");

      Object.assign(exportHost.style, {
        position: "fixed",
        top: "0",
        left: "-10000px",
        width: "210mm",
        overflow: "visible",
        pointerEvents: "none",
        zIndex: "-1",
        background: "#ffffff",
      });

      const pdfClone = element.cloneNode(true) as HTMLDivElement;

      pdfClone.classList.add("reports-export-area--pdf");
      pdfClone.style.width = "210mm";
      pdfClone.style.maxWidth = "210mm";
      pdfClone.style.margin = "0";

      exportHost.appendChild(pdfClone);
      document.body.appendChild(exportHost);

      // Replace cloned canvases with snapshots of the visible charts.
      // cloneNode() does not copy canvas drawing contents.
      const sourceCharts = [
        performanceChartRef.current,
        fatigueChartRef.current,
      ];

      const clonedCanvases = Array.from(
        pdfClone.querySelectorAll("canvas"),
      );

      clonedCanvases.forEach((canvas, index) => {
        const sourceChart = sourceCharts[index];

        if (!sourceChart) return;

        const image = document.createElement("img");

        image.src = sourceChart.toBase64Image("image/png");
        image.alt = canvas.getAttribute("aria-label") ?? "Report chart";

        Object.assign(image.style, {
          display: "block",
          width: "100%",
          height: "100%",
          objectFit: "contain",
        });

        canvas.replaceWith(image);
      });

      // Wait for fonts, images and the isolated layout.
      await document.fonts.ready;

      await Promise.all(
        Array.from(pdfClone.querySelectorAll("img")).map((image) =>
          image.decode().catch(() => undefined),
        ),
      );

      await waitForLayout();

      const chartsPage = pdfClone.querySelector<HTMLElement>(
        ".reports-pdf-page--charts",
      );

      const routesPage = pdfClone.querySelector<HTMLElement>(
        ".reports-pdf-page--routes",
      );

      if (!chartsPage || !routesPage) {
        throw new Error("PDF page elements could not be found.");
      }

      // Create exactly two portrait A4 pages.
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
        compress: true,
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      const pages = [chartsPage, routesPage];

      for (let index = 0; index < pages.length; index++) {
        await waitForLayout();

        const pageCanvas = await html2canvas(pages[index], {
          scale: 1.5,
          backgroundColor: "#ffffff",
          useCORS: true,
          logging: false,
          scrollX: 0,
          scrollY: 0,
        });

        if (index > 0) {
          pdf.addPage("a4", "portrait");
        }

        const imageData = pageCanvas.toDataURL(
          "image/jpeg",
          0.96,
        );

        pdf.addImage(
          imageData,
          "JPEG",
          0,
          0,
          pdfWidth,
          pdfHeight,
          undefined,
          "FAST",
        );

        // Release the temporary page image memory.
        pageCanvas.width = 1;
        pageCanvas.height = 1;

        // Give the browser an opportunity to update the interface.
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, 0);
        });
      }

      const filename = `${
        language === "tr" ? "SkyOps_Rapor" : "SkyOps_Report"
      }_${getLocalDateTime()}.pdf`;

      pdf.save(filename);
    } catch (exportError) {
      console.error("Report PDF export failed:", exportError);
      window.alert(t.pdfFailed);
    } finally {
      // Remove the temporary export copy.
      exportHost?.remove();

      // The original report page and charts were never resized.
      setExporting(false);
    }
  }



  const formattedGeneratedAt = summary
    ? new Intl.DateTimeFormat(
        language === "tr" ? "tr-TR" : "en-GB",
        {
          dateStyle: "short",
          timeStyle: "short",
        },
      ).format(new Date(summary.generatedAt))
    : "";

  return (
    <section className="reports-page">
      <div className="reports-toolbar">
        <div className="reports-generated-at">
          {summary && (
            <>
              <i className="fa-regular fa-clock" />
              <span>
                {t.generatedAt}: {formattedGeneratedAt}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          className="reports-pdf-button"
          onClick={() => void downloadPDF()}
          disabled={loading || !summary || exporting}
        >
          <i
            className={
              exporting
                ? "fa-solid fa-spinner fa-spin"
                : "fa-solid fa-file-pdf"
            }
          />
          <span>
            {exporting ? t.pdfPreparing : t.pdfDownload}
          </span>
        </button>
      </div>

      {loading && (
        <div className="reports-state" role="status">
          <i className="fa-solid fa-spinner fa-spin" />
          <span>{t.loading}</span>
        </div>
      )}

      {!loading && error && (
        <div className="reports-error" role="alert">
          <i className="fa-solid fa-circle-exclamation" />
          <span>
            {t.loadError} {error}
          </span>
          <button
            type="button"
            onClick={() => setRetryKey((current) => current + 1)}
          >
            {t.retry}
          </button>
        </div>
      )}

      {!loading && summary && (
        <div
          id="reports-pdf-export-area"
          className="reports-export-area"
          ref={pdfExportRef}
        >
          {/* PAGE 1: CHARTS */}
          <div className="reports-pdf-page reports-pdf-page--charts">
            <div className="reports-pdf-page-heading reports-pdf-only">
              <span className="reports-pdf-brand">SKYOPS</span>
              <h1>{t.reportTitle}</h1>
              <p>
                {t.generatedAt}: {formattedGeneratedAt}
              </p>
            </div>

            <div className="reports-chart-row">
              <section className="reports-card">
                <header className="reports-card-header">
                  <i className="fa-solid fa-chart-pie reports-icon-primary" />
                  <h2>{t.flightPerformance}</h2>
                </header>

                <div className="reports-chart-box">
                  <canvas
                    ref={performanceCanvasRef}
                    aria-label={t.flightPerformance}
                    role="img"
                  />
                </div>
              </section>

              <section className="reports-card">
                <header className="reports-card-header">
                  <i className="fa-solid fa-battery-half reports-icon-warning" />
                  <h2>{t.fatigueDistribution}</h2>
                </header>

                <div className="reports-chart-box">
                  <canvas
                    ref={fatigueCanvasRef}
                    aria-label={t.fatigueDistribution}
                    role="img"
                  />
                </div>
              </section>
            </div>
          </div>

          {/* PAGE 2: TOP ROUTES TABLE */}
          <div className="reports-pdf-page reports-pdf-page--routes">
            <div className="reports-pdf-page-heading reports-pdf-only">
              <span className="reports-pdf-brand">SKYOPS</span>
              <h1>{t.reportTitle}</h1>
              <p>
                {t.generatedAt}: {formattedGeneratedAt}
              </p>
            </div>

            <section className="reports-card reports-routes-card">
              <header className="reports-card-header">
                <i className="fa-solid fa-route reports-icon-success" />
                <h2>{t.topRoutes}</h2>
              </header>

              {summary.topRoutes.length > 0 ? (
                <table className="reports-routes-table">
                  <thead>
                    <tr>
                      <th scope="col">{t.rank}</th>
                      <th scope="col">{t.route}</th>
                      <th scope="col">{t.routeFlights}</th>
                    </tr>
                  </thead>

                  <tbody>
                    {summary.topRoutes.map((item, index) => (
                      <tr key={`${item.route}-${index}`}>
                        <td>
                          <span className="reports-route-rank">
                            {index + 1}
                          </span>
                        </td>

                        <td className="reports-table-route">
                          {item.route}
                        </td>

                        <td className="reports-table-count">
                          {item.count} {t.routeFlights}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="reports-empty-routes">
                  {t.noRouteData}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </section>
  );
}

export default ReportsPage;
