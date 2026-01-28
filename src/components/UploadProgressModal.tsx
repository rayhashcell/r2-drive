import { Check, X, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

export interface UploadFile {
  name: string;
  path: string;
  status: "pending" | "uploading" | "completed" | "error";
  error?: string;
}

interface UploadProgressModalProps {
  isOpen: boolean;
  onClose: () => void;
  files: UploadFile[];
  currentIndex: number;
  totalFiles: number;
}

export function UploadProgressModal({
  isOpen,
  onClose,
  files,
  currentIndex,
  totalFiles,
}: UploadProgressModalProps) {
  const completedCount = files.filter((f) => f.status === "completed").length;
  const errorCount = files.filter((f) => f.status === "error").length;
  const isComplete = completedCount + errorCount === totalFiles;
  const progress = totalFiles > 0 ? (completedCount / totalFiles) * 100 : 0;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => isComplete && !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Uploading Files</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span>
                {isComplete
                  ? errorCount > 0
                    ? `Completed with ${errorCount} error(s)`
                    : "All files uploaded!"
                  : `Uploading ${currentIndex + 1} of ${totalFiles}...`}
              </span>
              <span className="text-muted-foreground">
                {completedCount}/{totalFiles}
              </span>
            </div>
            <Progress value={progress} className={errorCount > 0 ? "[&>div]:bg-yellow-500" : ""} />
          </div>

          <ScrollArea className="h-[200px] rounded-md border">
            <div className="p-2 space-y-1">
              {files.map((file) => (
                <div
                  key={file.path}
                  className="flex items-center gap-3 px-3 py-2 rounded-md"
                >
                  <div className="flex-shrink-0">
                    {file.status === "pending" && (
                      <div className="w-4 h-4 rounded-full border-2 border-muted-foreground" />
                    )}
                    {file.status === "uploading" && (
                      <Loader2 className="w-4 h-4 animate-spin text-primary" />
                    )}
                    {file.status === "completed" && (
                      <div className="w-4 h-4 rounded-full bg-green-500 flex items-center justify-center">
                        <Check className="w-3 h-3 text-white" />
                      </div>
                    )}
                    {file.status === "error" && (
                      <div className="w-4 h-4 rounded-full bg-destructive flex items-center justify-center">
                        <X className="w-3 h-3 text-white" />
                      </div>
                    )}
                  </div>

                  <span
                    className={cn(
                      "flex-1 text-sm truncate",
                      file.status === "error" && "text-destructive",
                      file.status === "completed" && "text-green-500",
                      file.status === "uploading" && "text-primary",
                      file.status === "pending" && "text-muted-foreground"
                    )}
                    title={file.name}
                  >
                    {file.name}
                  </span>

                  {file.error && (
                    <span className="text-xs text-destructive">{file.error}</span>
                  )}
                </div>
              ))}
            </div>
          </ScrollArea>

          {isComplete && (
            <Button onClick={onClose} className="w-full">
              Done
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
