import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { R2Item } from "../../types";
import { Download, RefreshCw, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface PdfPreviewProps {
  item: R2Item;
}

export function PdfPreview({ item }: PdfPreviewProps) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    let url: string | null = null;

    async function loadPdf() {
      setIsLoading(true);
      setError(null);
      setPdfUrl(null);

      try {
        const data = await invoke<number[]>("get_file_binary", {
          key: item.key,
        });

        if (!mounted) return;

        const uint8Array = new Uint8Array(data);
        const blob = new Blob([uint8Array], { type: "application/pdf" });
        url = URL.createObjectURL(blob);
        setPdfUrl(url);
      } catch (err) {
        console.error("Failed to load PDF:", err);
        if (mounted) {
          setError(err instanceof Error ? err.message : "Failed to load PDF");
        }
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }

    loadPdf();

    return () => {
      mounted = false;
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [item.key]);

  const handleDownload = async () => {
    try {
      await invoke("download_file", { key: item.key });
    } catch (err) {
      console.error("Download failed:", err);
    }
  };

  return (
    <main className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <Badge variant="secondary" className="font-mono text-xs px-3 py-1.5">
          <span className="text-muted-foreground mr-1">FILE://</span>
          <span className="text-accent">{item.key}</span>
        </Badge>
      </div>

      {/* Content Container */}
      <Card className="flex-1 overflow-hidden flex flex-col">
        {/* Toolbar */}
        <div className="px-4 py-2 flex items-center justify-between border-b">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium">
              {item.name}
            </span>
            <Badge variant="outline" className="font-mono text-xs">
              PDF
            </Badge>
          </div>
          <Button onClick={handleDownload} size="sm">
            <Download className="h-4 w-4 mr-2" />
            Download
          </Button>
        </div>

        {/* PDF Viewer */}
        <div className="flex-1 overflow-hidden relative bg-white">
          {isLoading ? (
            <div className="absolute inset-0 flex items-center justify-center bg-muted">
              <RefreshCw className="h-8 w-8 animate-spin text-accent" />
            </div>
          ) : error ? (
            <div className="absolute inset-0 flex items-center justify-center text-center p-8 bg-muted">
              <div>
                <FileText className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
                <p className="text-destructive font-medium mb-2">
                  Failed to load PDF
                </p>
                <p className="text-xs text-muted-foreground mb-4">
                  {error}
                </p>
                <Button variant="outline" size="sm" onClick={handleDownload}>
                  Download to view
                </Button>
              </div>
            </div>
          ) : (
            <iframe
              src={pdfUrl || ""}
              className="w-full h-full border-none"
              title={item.name}
            />
          )}
        </div>
      </Card>
    </main>
  );
}
