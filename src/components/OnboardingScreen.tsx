import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Cloud, Lock, FileText, ArrowLeft, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface OnboardingScreenProps {
  onComplete: () => void;
}

export function OnboardingScreen({ onComplete }: OnboardingScreenProps) {
  const [step, setStep] = useState<"welcome" | "config">("welcome");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testSuccess, setTestSuccess] = useState(false);

  const [accountId, setAccountId] = useState("");
  const [accessKeyId, setAccessKeyId] = useState("");
  const [secretAccessKey, setSecretAccessKey] = useState("");
  const [bucketName, setBucketName] = useState("");

  const handleTestConnection = async () => {
    if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
      setError("Please fill in all required fields");
      return;
    }
    setIsLoading(true);
    setError(null);
    setTestSuccess(false);
    try {
      await invoke("test_r2_connection", { accountId, accessKeyId, secretAccessKey, bucketName });
      setTestSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveAndConnect = async () => {
    if (!testSuccess) {
      setError("Please test the connection first");
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      await invoke("save_r2_config", { accountId, accessKeyId, secretAccessKey, bucketName });
      await invoke("connect_r2");
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  };

  if (step === "welcome") {
    return (
      <div className="h-screen flex items-center justify-center p-8 bg-background">
        <div className="max-w-lg text-center">
          <div className="w-24 h-24 mx-auto mb-8 rounded-2xl bg-primary/10 border border-primary flex items-center justify-center">
            <Cloud className="w-12 h-12 text-primary" />
          </div>

          <h1 className="text-3xl font-bold mb-4">Welcome to R2.DRIVE</h1>
          <p className="text-lg text-muted-foreground mb-8">
            A secure cloud drive powered by Cloudflare R2.
          </p>

          <div className="space-y-4 mb-8 text-left">
            <Card>
              <CardContent className="flex items-start gap-3 p-4">
                <Cloud className="w-5 h-5 mt-0.5 text-primary flex-shrink-0" />
                <div>
                  <p className="font-medium">Cloud Storage</p>
                  <p className="text-sm text-muted-foreground">
                    Browse and manage your files stored in Cloudflare R2
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex items-start gap-3 p-4">
                <Lock className="w-5 h-5 mt-0.5 text-green-500 flex-shrink-0" />
                <div>
                  <p className="font-medium">End-to-End Encryption</p>
                  <p className="text-sm text-muted-foreground">
                    Encrypt sensitive files with AES-256-GCM
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex items-start gap-3 p-4">
                <FileText className="w-5 h-5 mt-0.5 text-yellow-500 flex-shrink-0" />
                <div>
                  <p className="font-medium">File Preview</p>
                  <p className="text-sm text-muted-foreground">
                    Preview Markdown, images, JSON, and more
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          <Button size="lg" onClick={() => setStep("config")}>
            Get Started
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex items-center justify-center p-8 bg-background">
      <div className="w-full max-w-md">
        <Button variant="ghost" className="mb-6" onClick={() => setStep("welcome")}>
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back
        </Button>

        <Card>
          <CardHeader>
            <CardTitle>Configure R2 Storage</CardTitle>
            <CardDescription>
              Enter your Cloudflare R2 credentials to connect your cloud drive.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>
                Account ID <span className="text-destructive">*</span>
              </Label>
              <Input
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                placeholder="Your Cloudflare Account ID"
              />
            </div>

            <div className="space-y-2">
              <Label>
                Access Key ID <span className="text-destructive">*</span>
              </Label>
              <Input
                value={accessKeyId}
                onChange={(e) => setAccessKeyId(e.target.value)}
                placeholder="R2 Access Key ID"
              />
            </div>

            <div className="space-y-2">
              <Label>
                Secret Access Key <span className="text-destructive">*</span>
              </Label>
              <Input
                type="password"
                value={secretAccessKey}
                onChange={(e) => setSecretAccessKey(e.target.value)}
                placeholder="R2 Secret Access Key"
              />
            </div>

            <div className="space-y-2">
              <Label>
                Bucket Name <span className="text-destructive">*</span>
              </Label>
              <Input
                value={bucketName}
                onChange={(e) => setBucketName(e.target.value)}
                placeholder="my-bucket"
              />
            </div>

            {error && (
              <div className="p-3 rounded-md bg-destructive/10 text-destructive text-sm border border-destructive/30">
                {error}
              </div>
            )}

            {testSuccess && (
              <div className="p-3 rounded-md bg-green-500/10 text-green-500 text-sm border border-green-500/30 flex items-center gap-2">
                <Check className="w-4 h-4" />
                Connection successful!
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={handleTestConnection}
                disabled={isLoading || !accountId || !accessKeyId || !secretAccessKey || !bucketName}
              >
                {isLoading && !testSuccess && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Test Connection
              </Button>
              <Button
                className="flex-1"
                onClick={handleSaveAndConnect}
                disabled={isLoading || !testSuccess}
              >
                {isLoading && testSuccess && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Save & Connect
              </Button>
            </div>
          </CardContent>
        </Card>

        <p className="text-xs text-center mt-4 text-muted-foreground">
          Your credentials are stored securely in the system keychain.
        </p>
      </div>
    </div>
  );
}
