import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { R2Item } from "../../types";
import { Download, RefreshCw, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface TextPreviewProps {
  item: R2Item;
}

export function TextPreview({ item }: TextPreviewProps) {
  const [content, setContent] = useState<string>("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    async function loadContent() {
      setIsLoading(true);
      setError(null);
      setContent("");

      try {
        const text = await invoke<string>("get_note_content", {
          key: item.key,
        });
        if (mounted) {
          setContent(text);
        }
      } catch (err) {
        console.error("Failed to load text content:", err);
        if (mounted) {
          setError(
            err instanceof Error ? err.message : "Failed to load content",
          );
        }
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }

    loadContent();

    return () => {
      mounted = false;
    };
  }, [item.key]);

  const handleDownload = async () => {
    try {
      await invoke("download_file", { key: item.key });
    } catch (err) {
      console.error("Download failed:", err);
    }
  };

  const extension = item.name.split(".").pop()?.toLowerCase() || "";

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
              {extension.toUpperCase()}
            </Badge>
          </div>
          <Button onClick={handleDownload} size="sm">
            <Download className="h-4 w-4 mr-2" />
            Download
          </Button>
        </div>

        {/* Text Content */}
        <div className="flex-1 overflow-auto p-4 bg-muted/30 relative">
          {isLoading ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <RefreshCw className="h-8 w-8 animate-spin text-accent" />
            </div>
          ) : error ? (
            <div className="absolute inset-0 flex items-center justify-center text-center p-8">
              <div>
                <FileText className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
                <p className="text-destructive font-medium mb-2">
                  Failed to load content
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
            <pre className="font-mono text-sm whitespace-pre-wrap break-words text-foreground">
              {content}
            </pre>
          )}
        </div>
      </Card>
    </main>
  );
}
