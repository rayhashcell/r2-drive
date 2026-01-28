/**
 * BlockNoteEditor Component
 * 
 * Rich-text editor built on BlockNote with shadcn/ui integration.
 * Replaces TiptapEditor with modern block-based editing.
 * 
 * @see design-system/r2.drive/MASTER.md → "BlockNote Editor Integration"
 */

import { BlockNoteSchema, createCodeBlockSpec } from "@blocknote/core";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import { codeBlockOptions } from "@blocknote/code-block";
import "@blocknote/shadcn/style.css";
import {
  forwardRef,
  useImperativeHandle,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import { useTheme } from "@/hooks/useTheme";

export interface BlockNoteEditorMethods {
  getMarkdown: () => string;
  setMarkdown: (markdown: string) => void;
  focus: () => void;
  scrollToHeading: (id: string) => void;
}

export interface BlockNoteEditorProps {
  /** Initial markdown content */
  markdown?: string;
  /** Callback when content changes */
  onChange?: (markdown: string) => void;
  /** Placeholder text when editor is empty (not currently used by BlockNote) */
  placeholder?: string;
  /** Whether the editor is read-only */
  readOnly?: boolean;
  /** Additional CSS class names */
  className?: string;
}

// Create schema outside component to ensure it's only created once
const schema = BlockNoteSchema.create().extend({
  blockSpecs: {
    codeBlock: createCodeBlockSpec(codeBlockOptions),
  },
});

export const BlockNoteEditor = forwardRef<BlockNoteEditorMethods, BlockNoteEditorProps>(
  ({ markdown = "", onChange, placeholder: _placeholder, readOnly = false, className }, ref) => {
    const { theme } = useTheme();
    const isInitializedRef = useMemo(() => ({ current: false }), []);
    const lastMarkdownRef = useMemo(() => ({ current: markdown }), []);
    const isUpdatingRef = useMemo(() => ({ current: false }), []);

    const editor = useCreateBlockNote({
      schema,
    });

    // Initialize content from markdown on first load
    useEffect(() => {
      if (!editor || isInitializedRef.current) return;
      
      if (markdown) {
        try {
          const blocks = editor.tryParseMarkdownToBlocks(markdown);
          if (blocks.length > 0) {
            editor.replaceBlocks(editor.document, blocks);
          }
        } catch (e) {
          console.warn("Failed to parse initial markdown:", e);
        }
      }
      
      lastMarkdownRef.current = markdown;
      isInitializedRef.current = true;
    }, [editor, markdown]);

    // Update content when markdown prop changes (after initialization)
    useEffect(() => {
      if (!editor || !isInitializedRef.current || isUpdatingRef.current) return;
      if (markdown === lastMarkdownRef.current) return;

      try {
        isUpdatingRef.current = true;
        const blocks = editor.tryParseMarkdownToBlocks(markdown);
        editor.replaceBlocks(editor.document, blocks);
        lastMarkdownRef.current = markdown;
      } catch (e) {
        console.warn("Failed to update markdown:", e);
      } finally {
        isUpdatingRef.current = false;
      }
    }, [editor, markdown]);

    // Expose methods via ref
    useImperativeHandle(
      ref,
      () => ({
        getMarkdown: () => {
          if (!editor) return "";
          // Use synchronous approach - return cached value
          return lastMarkdownRef.current;
        },
        setMarkdown: (md: string) => {
          if (!editor) return;
          isUpdatingRef.current = true;
          try {
            const blocks = editor.tryParseMarkdownToBlocks(md);
            editor.replaceBlocks(editor.document, blocks);
            lastMarkdownRef.current = md;
          } catch (e) {
            console.warn("Failed to set markdown:", e);
          } finally {
            isUpdatingRef.current = false;
          }
        },
        focus: () => {
          editor?.focus();
        },
        scrollToHeading: (id: string) => {
          if (!editor) return;
          
          // Helper function to extract plain text from block content
          const getPlainText = (content: unknown): string => {
            if (!content) return "";
            if (typeof content === "string") return content;
            if (Array.isArray(content)) {
              return content
                .map((item) => {
                  if (typeof item === "string") return item;
                  if (item && typeof item === "object") {
                    // Handle text nodes
                    if ("text" in item) {
                      return (item as { text: string }).text;
                    }
                    // Handle link nodes - extract the text content
                    if ("type" in item && (item as { type: string }).type === "link") {
                      const linkItem = item as { content?: unknown };
                      return getPlainText(linkItem.content);
                    }
                  }
                  return "";
                })
                .join("");
            }
            return "";
          };
          
          // Find the heading block by ID or by matching title
          for (const block of editor.document) {
            if ((block as { type: string }).type === "heading") {
              // Get the heading text (handles nested content including links)
              const title = getPlainText(block.content);
              
              // Generate ID from title (same logic as TOC extraction)
              const headingId = title
                .toLowerCase()
                .replace(/[^\p{L}\p{N}\s-]/gu, "")
                .replace(/\s+/g, "-");
              
              if (headingId === id || block.id === id) {
                // Focus on this block
                editor.focus();
                editor.setTextCursorPosition(block.id, "start");
                
                // Try to scroll the DOM element into view
                setTimeout(() => {
                  // BlockNote uses data-id attribute for block identification
                  const element = document.querySelector(`[data-id="${block.id}"]`) ||
                                  document.querySelector(`[data-block-id="${block.id}"]`) ||
                                  document.querySelector(`[data-node-type="blockContainer"][data-id="${block.id}"]`);
                  if (element) {
                    element.scrollIntoView({ behavior: "smooth", block: "start" });
                  }
                }, 100);
                
                return;
              }
            }
          }
        },
      }),
      [editor]
    );

    // Handle content changes
    const handleChange = useCallback(async () => {
      if (!editor || !isInitializedRef.current || isUpdatingRef.current) return;

      try {
        const md = await editor.blocksToMarkdownLossy(editor.document);
        
        // Only trigger onChange if content actually changed
        if (md !== lastMarkdownRef.current) {
          lastMarkdownRef.current = md;
          onChange?.(md);
        }
      } catch (e) {
        console.warn("Failed to serialize markdown:", e);
      }
    }, [editor, onChange]);

    // Determine theme for BlockNote
    const blockNoteTheme = theme === "dark" ? "dark" : "light";

    return (
      <div className={`bn-container-wrapper h-full ${className || ""}`}>
        <BlockNoteView
          editor={editor}
          editable={!readOnly}
          onChange={handleChange}
          theme={blockNoteTheme}
          sideMenu={true}
        />
      </div>
    );
  }
);

BlockNoteEditor.displayName = "BlockNoteEditor";

export default BlockNoteEditor;
