import { useState, useEffect } from "react";
import { Lock, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEncryption } from "@/hooks/useEncryption";

interface EncryptModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  fileName: string;
}

export function EncryptModal({ isOpen, onClose, onConfirm, fileName }: EncryptModalProps) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const { hasGlobalPassword, setGlobalPassword } = useEncryption();

  useEffect(() => {
    if (isOpen) {
      setIsLoading(true);
      hasGlobalPassword()
        .then((has) => {
          setHasPassword(has);
          setIsLoading(false);
        })
        .catch(() => {
          setHasPassword(false);
          setIsLoading(false);
        });
    }
  }, [isOpen, hasGlobalPassword]);

  const handleConfirm = async () => {
    if (hasPassword) {
      onConfirm();
      return;
    }

    if (!password) {
      setError("Please enter a password");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }

    try {
      await setGlobalPassword(password);
      setHasPassword(true);
      onConfirm();
      setPassword("");
      setConfirmPassword("");
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to set password");
    }
  };

  const handleClose = () => {
    setPassword("");
    setConfirmPassword("");
    setError("");
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Encrypt Note</DialogTitle>
        </DialogHeader>

        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-yellow-500/20 flex items-center justify-center">
                <Lock className="h-5 w-5 text-yellow-500" />
              </div>
              <div>
                <p className="text-sm font-medium">Encrypting</p>
                <p className="text-xs text-muted-foreground font-mono">{fileName}</p>
              </div>
            </div>

            {hasPassword ? (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">
                  This note will be encrypted using your global encryption password.
                </p>
                <p className="text-xs text-muted-foreground">
                  The encrypted file will be renamed to{" "}
                  <span className="text-yellow-500 font-mono">{fileName}.enc</span>
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Set a global encryption password. This password will be used for all encrypted notes.
                </p>
                <div className="space-y-2">
                  <Label>Password</Label>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password (min 8 characters)"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Confirm Password</Label>
                  <Input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                  />
                </div>
                {error && <p className="text-sm text-destructive">{error}</p>}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button onClick={handleConfirm} disabled={isLoading}>
            {hasPassword ? "Encrypt" : "Set Password & Encrypt"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
