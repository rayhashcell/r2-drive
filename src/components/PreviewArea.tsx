/**
 * PreviewArea Component
 * 
 * Main content area for file preview and editing.
 * Routes to appropriate preview component based on file type.
 * 
 * @see design-system/r2.drive/pages/editor.md → "Three-Panel Editor Layout"
 */

import { forwardRef } from "react";
import type { R2Item, TocItem } from "../types";
import { getFileCategory } from "../types";
import {
  MarkdownPreview,
  type MarkdownPreviewRef,
} from "./previews/MarkdownPreview";
import { ImagePreview } from "./previews/ImagePreview";
import { JsonPreview } from "./previews/JsonPreview";
import { GenericFilePreview } from "./previews/GenericFilePreview";
import { PdfPreview } from "./previews/PdfPreview";
import { TextPreview } from "./previews/TextPreview";
import { Folder, File } from "lucide-react";
import { Card } from "@/components/ui/card";

interface PreviewAreaProps {
  selectedItem: R2Item | null;
  onEncrypt: () => void;
  onNoteUpdated?: () => void;
  onNoteRenamed?: (oldKey: string, newKey: string) => void;
  onTocUpdate?: (toc: TocItem[]) => void;
}

export const PreviewArea = forwardRef<MarkdownPreviewRef, PreviewAreaProps>(
  (
    { selectedItem, onEncrypt, onNoteUpdated, onNoteRenamed, onTocUpdate },
    ref,
  ) => {
    if (!selectedItem) {
      return <EmptyState />;
    }

    if (selectedItem.isFolder) {
      return <FolderView folder={selectedItem} />;
    }

    const category = getFileCategory(selectedItem.name);

    switch (category) {
      case "markdown":
        return (
          <MarkdownPreview
            ref={ref}
            item={selectedItem}
            onEncrypt={onEncrypt}
            onNoteUpdated={onNoteUpdated}
            onNoteRenamed={onNoteRenamed}
            onTocUpdate={onTocUpdate}
          />
        );

      case "image":
        return <ImagePreview item={selectedItem} />;

      case "json":
        return <JsonPreview item={selectedItem} />;

      case "document":
      case "code":
        const ext = selectedItem.name.split(".").pop()?.toLowerCase();
        if (ext === "pdf") {
          return <PdfPreview item={selectedItem} />;
        }
        return <TextPreview item={selectedItem} />;

      default:
        return <GenericFilePreview item={selectedItem} />;
    }
  },
);

PreviewArea.displayName = "PreviewArea";

// Empty state - no file selected
function EmptyState() {
  return (
    <main className="h-full flex flex-col overflow-hidden">
      <Card className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <File className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
          <p className="text-sm font-medium text-muted-foreground">
            Select a file to preview
          </p>
          <p className="text-xs text-muted-foreground mt-2">
            Choose a file from the sidebar to view or edit
          </p>
        </div>
      </Card>
    </main>
  );
}

// Folder view
function FolderView({ folder }: { folder: R2Item }) {
  return (
    <main className="h-full flex flex-col overflow-hidden">
      <Card className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <Folder className="w-16 h-16 mx-auto mb-4 text-accent" />
          <p className="text-lg font-semibold text-foreground">
            {folder.name}
          </p>
          <p className="text-xs text-muted-foreground mt-2 uppercase tracking-wider">
            Folder
          </p>
        </div>
      </Card>
    </main>
  );
}
