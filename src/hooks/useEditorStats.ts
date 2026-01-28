import { useMemo } from 'react';

/**
 * Statistics about the editor content.
 */
export interface EditorStats {
  /** Number of words in the content */
  wordCount: number;
  /** Number of lines in the content */
  lineCount: number;
  /** Number of characters in the content */
  charCount: number;
  /** Number of characters excluding whitespace */
  charCountNoSpaces: number;
}

/**
 * Calculate word count from content.
 * Splits on whitespace and filters empty strings.
 * 
 * @param content - The text content to analyze
 * @returns Number of words
 */
function calculateWordCount(content: string): number {
  if (!content || content.trim().length === 0) {
    return 0;
  }
  
  // Split on whitespace and filter out empty strings
  const words = content
    .trim()
    .split(/\s+/)
    .filter(word => word.length > 0);
  
  return words.length;
}

/**
 * Calculate line count from content.
 * Counts newline characters + 1 for the last line.
 * 
 * @param content - The text content to analyze
 * @returns Number of lines
 */
function calculateLineCount(content: string): number {
  if (!content || content.length === 0) {
    return 1; // Empty content still has 1 line
  }
  
  // Count newlines and add 1 for the last line
  const newlineCount = (content.match(/\n/g) || []).length;
  return newlineCount + 1;
}

/**
 * Calculate character count from content.
 * 
 * @param content - The text content to analyze
 * @returns Number of characters
 */
function calculateCharCount(content: string): number {
  return content?.length || 0;
}

/**
 * Calculate character count excluding whitespace.
 * 
 * @param content - The text content to analyze
 * @returns Number of characters without whitespace
 */
function calculateCharCountNoSpaces(content: string): number {
  if (!content) {
    return 0;
  }
  return content.replace(/\s/g, '').length;
}

/**
 * Custom hook to calculate editor statistics from content.
 * Uses memoization to avoid recalculating on every render.
 * 
 * @param content - The markdown content to analyze
 * @returns EditorStats object with word count, line count, and character counts
 * 
 * Requirements: 1.7 - Responsive feedback for editor content changes
 */
export function useEditorStats(content: string): EditorStats {
  const stats = useMemo<EditorStats>(() => ({
    wordCount: calculateWordCount(content),
    lineCount: calculateLineCount(content),
    charCount: calculateCharCount(content),
    charCountNoSpaces: calculateCharCountNoSpaces(content),
  }), [content]);

  return stats;
}

export default useEditorStats;
