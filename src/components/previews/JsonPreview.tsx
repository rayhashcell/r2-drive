import { useState, useEffect, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { R2Item } from '../../types';
import { formatFileSize } from '../../types';
import { Download, Copy, Maximize2, Minimize2, RefreshCw, FileJson, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface JsonPreviewProps {
  item: R2Item;
}

function JsonSyntaxHighlight({ json, expanded }: { json: unknown; expanded: boolean }) {
  const formatted = useMemo(() => {
    try {
      return JSON.stringify(json, null, expanded ? 2 : 0);
    } catch {
      return String(json);
    }
  }, [json, expanded]);

  const highlighted = useMemo(() => {
    return formatted
      .replace(/"([^"]+)":/g, '<span class="text-accent">"$1"</span>:')
      .replace(/: "([^"]*)"([,\n\]}])/g, ': <span class="text-green-600 dark:text-green-400">"$1"</span>$2')
      .replace(/: (-?\d+\.?\d*)([,\n\]}])/g, ': <span class="text-blue-600 dark:text-blue-400">$1</span>$2')
      .replace(/: (true|false)([,\n\]}])/g, ': <span class="text-purple-600 dark:text-purple-400">$1</span>$2')
      .replace(/: (null)([,\n\]}])/g, ': <span class="text-muted-foreground">$1</span>$2');
  }, [formatted]);

  return (
    <pre className="text-sm font-mono whitespace-pre-wrap break-all text-foreground">
      <code dangerouslySetInnerHTML={{ __html: highlighted }} />
    </pre>
  );
}

export function JsonPreview({ item }: JsonPreviewProps) {
  const [content, setContent] = useState<string>('');
  const [parsedJson, setParsedJson] = useState<unknown>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const loadJson = async () => {
      setIsLoading(true);
      setError(null);
      setParseError(null);

      try {
        const data = await invoke<string>('get_note_content', { key: item.key });
        setContent(data);

        try {
          const parsed = JSON.parse(data);
          setParsedJson(parsed);
        } catch (e) {
          setParseError(e instanceof Error ? e.message : 'Invalid JSON');
          setParsedJson(null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load file');
      } finally {
        setIsLoading(false);
      }
    };

    loadJson();
  }, [item.key]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Copy failed:', err);
    }
  };

  const handleDownload = async () => {
    try {
      await invoke('download_file', { key: item.key });
    } catch (err) {
      console.error('Download failed:', err);
    }
  };

  return (
    <main className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-4">
          <Badge variant="secondary" className="font-mono text-xs px-3 py-1.5">
            <span className="text-muted-foreground mr-1">FILE://</span>
            <span className="text-accent">{item.key}</span>
          </Badge>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="text-accent">&gt;</span>
            <span>SIZE: {formatFileSize(item.size || 0)}</span>
          </div>
        </div>
      </div>

      {/* JSON Container */}
      <Card className="flex-1 overflow-hidden flex flex-col">
        {/* Toolbar */}
        <div className="px-4 py-2 flex items-center justify-between border-b">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium">
              {item.name}
            </span>
            <Badge variant="outline" className="font-mono text-xs">
              JSON
            </Badge>
            {parseError && (
              <Badge variant="destructive" className="font-mono text-xs">
                INVALID
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setExpanded(!expanded)}
              title={expanded ? 'Collapse' : 'Expand'}
            >
              {expanded ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={handleCopy}
              title="Copy to clipboard"
            >
              {copied ? (
                <Check className="h-4 w-4 text-green-500" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </Button>
            <div className="w-px h-6 mx-2 bg-border" />
            <Button onClick={handleDownload} size="sm">
              <Download className="h-4 w-4 mr-2" />
              Download
            </Button>
          </div>
        </div>

        {/* JSON Display */}
        <div className="flex-1 overflow-auto p-4 bg-muted/30">
          {isLoading ? (
            <div className="flex items-center justify-center h-full">
              <div className="flex flex-col items-center gap-3">
                <RefreshCw className="h-8 w-8 animate-spin text-accent" />
                <span className="text-sm text-muted-foreground">
                  Loading JSON...
                </span>
              </div>
            </div>
          ) : error ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <FileJson className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
                <span className="text-sm text-destructive">{error}</span>
              </div>
            </div>
          ) : parseError ? (
            <div>
              <div className="mb-4 px-4 py-2 rounded-lg text-sm bg-destructive/10 text-destructive border border-destructive/30">
                <span className="font-medium">Parse Error: </span>{parseError}
              </div>
              <pre className="text-sm font-mono whitespace-pre-wrap break-all text-muted-foreground">
                {content}
              </pre>
            </div>
          ) : (
            <JsonSyntaxHighlight json={parsedJson} expanded={expanded} />
          )}
        </div>
      </Card>
    </main>
  );
}
