import {
  Download,
  Share2,
  Trash2,
  FileText,
  FileCode,
  FileImage,
  File,
  Lock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import type { R2Item, TocItem } from "@/types";
import { getFileCategory, formatFileSize } from "@/types";

interface RightPanelProps {
  selectedItem: R2Item | null;
  toc?: TocItem[];
  onDelete?: (item: R2Item) => void;
  onExport?: (item: R2Item) => void;
  onShare?: (item: R2Item) => void;
  onTocClick?: (id: string) => void;
}

function FileTypeIcon({
  category,
  className,
}: {
  category: string;
  className?: string;
}) {
  switch (category) {
    case "markdown":
    case "text":
      return <FileText className={className} />;
    case "code":
      return <FileCode className={className} />;
    case "image":
      return <FileImage className={className} />;
    default:
      return <File className={className} />;
  }
}

export function RightPanel({
  selectedItem,
  toc = [],
  onDelete,
  onExport,
  onShare,
  onTocClick,
}: RightPanelProps) {
  const category = selectedItem ? getFileCategory(selectedItem.name) : null;
  const isMarkdown = category === "markdown";

  const formatDate = (dateStr?: string): string => {
    if (!dateStr) return "Unknown";
    const date = new Date(dateStr);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  return (
    <aside className="h-full flex flex-col gap-3 pt-[52px]">
      {/* Table of Contents - Only for Markdown files */}
      {isMarkdown && toc.length > 0 && (
        <Card className="flex-1 overflow-hidden flex flex-col">
          <CardHeader className="py-3 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Table of Contents
            </CardTitle>
          </CardHeader>
          <CardContent className="flex-1 p-0 overflow-hidden">
            <ScrollArea className="h-full" orientation="both">
              <div className="px-4 pb-4 space-y-1 min-w-max">
                {toc.map((item, index) => (
                  <div
                    key={index}
                    onClick={() => onTocClick?.(item.id)}
                    className={cn(
                      "flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer transition-colors hover:bg-accent/10 dark:hover:bg-accent/30 whitespace-nowrap",
                    )}
                    style={{ paddingLeft: `${(item.level - 1) * 12 + 8}px` }}
                  >
                    <span
                      className={cn(
                        "rounded-full flex-shrink-0",
                        item.level === 1
                          ? "w-1.5 h-1.5 bg-primary"
                          : "w-1 h-1 bg-muted-foreground",
                      )}
                    />
                    <span
                      className={cn(
                        "text-xs",
                        item.level === 1
                          ? "text-primary"
                          : "text-muted-foreground",
                      )}
                    >
                      {item.title}
                    </span>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>
      )}

      {/* Empty TOC State for Markdown */}
      {isMarkdown && toc.length === 0 && (
        <Card className="flex-1 flex flex-col">
          <CardHeader className="py-3 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Table of Contents
            </CardTitle>
          </CardHeader>
          <CardContent className="flex-1 flex items-center justify-center">
            <p className="text-xs text-muted-foreground">No headings found</p>
          </CardContent>
        </Card>
      )}

      {/* File Info - For non-Markdown files */}
      {selectedItem && !isMarkdown && (
        <Card className="flex-1 overflow-hidden flex flex-col">
          <CardHeader className="py-3 px-4">
            <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              File Info
            </CardTitle>
          </CardHeader>
          <CardContent className="flex-1 px-4 pb-4 space-y-4">
            {/* File Icon & Name */}
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted">
              {selectedItem.isEncrypted ? (
                <Lock className="w-8 h-8 text-yellow-500 flex-shrink-0" />
              ) : (
                <FileTypeIcon
                  category={category!}
                  className="w-8 h-8 text-primary flex-shrink-0"
                />
              )}
              <div className="min-w-0 flex-1">
                <p
                  className="text-sm font-medium truncate"
                  title={selectedItem.name}
                >
                  {selectedItem.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {selectedItem.name.split(".").pop()?.toUpperCase()}
                </p>
              </div>
            </div>

            {/* File Details */}
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-xs text-muted-foreground">Size</span>
                <span className="text-sm font-medium">
                  {formatFileSize(selectedItem.size || 0)}
                </span>
              </div>
              <Separator />
              <div className="flex justify-between items-center">
                <span className="text-xs text-muted-foreground">Modified</span>
                <span className="text-sm">
                  {formatDate(selectedItem.lastModified)}
                </span>
              </div>
              <Separator />
              <div className="flex justify-between items-center">
                <span className="text-xs text-muted-foreground">Type</span>
                <span className="text-sm capitalize">{category}</span>
              </div>
              {selectedItem.isEncrypted && (
                <>
                  <Separator />
                  <div className="flex justify-between items-center">
                    <span className="text-xs text-muted-foreground">
                      Status
                    </span>
                    <span className="text-sm text-yellow-500">Encrypted</span>
                  </div>
                </>
              )}
            </div>

            {/* Path */}
            <div className="pt-2">
              <span className="text-xs text-muted-foreground block mb-1">
                Path
              </span>
              <p className="text-xs break-all text-muted-foreground">
                {selectedItem.key}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Empty State */}
      {!selectedItem && (
        <Card className="flex-1 flex flex-col items-center justify-center">
          <CardContent className="text-center">
            <p className="text-sm text-muted-foreground">Select a file</p>
            <p className="text-xs text-muted-foreground mt-1">
              to view details
            </p>
          </CardContent>
        </Card>
      )}

      {/* Quick Actions */}
      <Card>
        <CardHeader className="py-3 px-4">
          <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Quick Actions
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          <div className="grid grid-cols-3 gap-2">
            <Button
              variant="outline"
              size="sm"
              className="flex flex-col h-auto py-3 gap-1"
              onClick={() => selectedItem && onExport?.(selectedItem)}
              disabled={!selectedItem}
            >
              <Download className="h-4 w-4" />
              <span className="text-[10px]">Export</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex flex-col h-auto py-3 gap-1"
              onClick={() => selectedItem && onShare?.(selectedItem)}
              disabled={!selectedItem}
            >
              <Share2 className="h-4 w-4" />
              <span className="text-[10px]">Share</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex flex-col h-auto py-3 gap-1 hover:bg-destructive hover:text-destructive-foreground hover:border-destructive"
              onClick={() => selectedItem && onDelete?.(selectedItem)}
              disabled={!selectedItem}
            >
              <Trash2 className="h-4 w-4" />
              <span className="text-[10px]">Delete</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    </aside>
  );
}
