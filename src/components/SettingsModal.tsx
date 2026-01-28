import { useState, useEffect } from "react";
import { Sun, Moon, Settings, Cloud, Info, Eye, EyeOff, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useTheme } from "@/hooks/useTheme";
import { useR2Config, type R2Config } from "@/hooks/useR2Config";
import { useSync, type SyncSettings, type ConflictResolution } from "@/hooks/useSync";
import {
  useEncryptionSession,
  SESSION_TIMEOUT_OPTIONS,
  type SessionTimeoutMs,
} from "@/contexts/EncryptionSessionContext";
import {
  useAutoSave,
  AUTO_SAVE_INTERVALS,
  type AutoSaveIntervalMs,
} from "@/contexts/AutoSaveContext";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
        </DialogHeader>
        <Tabs defaultValue="appearance" className="flex-1 overflow-hidden flex flex-col">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="appearance" className="gap-2">
              <Sun className="h-4 w-4" />
              Appearance
            </TabsTrigger>
            <TabsTrigger value="general" className="gap-2">
              <Settings className="h-4 w-4" />
              General
            </TabsTrigger>
            <TabsTrigger value="sync" className="gap-2">
              <Cloud className="h-4 w-4" />
              Cloud Sync
            </TabsTrigger>
          </TabsList>
          <div className="flex-1 overflow-y-auto mt-4">
            <TabsContent value="appearance" className="m-0">
              <AppearanceTab />
            </TabsContent>
            <TabsContent value="general" className="m-0">
              <GeneralTab />
            </TabsContent>
            <TabsContent value="sync" className="m-0">
              <SyncTab />
            </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function AppearanceTab() {
  const { theme, setTheme, isDark } = useTheme();

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Theme</CardTitle>
          <CardDescription>Select your preferred color scheme</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-4">
            <Button
              variant={theme === "light" ? "default" : "outline"}
              className="flex flex-col gap-2 h-auto py-4"
              onClick={() => setTheme("light")}
            >
              <Sun className="h-6 w-6" />
              <span>Light</span>
            </Button>
            <Button
              variant={theme === "dark" ? "default" : "outline"}
              className="flex flex-col gap-2 h-auto py-4"
              onClick={() => setTheme("dark")}
            >
              <Moon className="h-6 w-6" />
              <span>Dark</span>
            </Button>
            <Button
              variant={theme === "system" ? "default" : "outline"}
              className="flex flex-col gap-2 h-auto py-4"
              onClick={() => setTheme("system")}
            >
              <Settings className="h-6 w-6" />
              <span>System</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Info className="h-4 w-4" />
            Current Theme
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Currently using <span className="font-medium text-foreground">{isDark ? "Dark" : "Light"}</span> theme
            {theme === "system" && " (following system preference)"}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function GeneralTab() {
  const { timeoutMs, setSessionTimeout } = useEncryptionSession();
  const { autoSaveEnabled, setAutoSaveEnabled, autoSaveInterval, setAutoSaveInterval } = useAutoSave();

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Security</CardTitle>
          <CardDescription>Configure security settings</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Session Lock Timeout</Label>
              <p className="text-sm text-muted-foreground">Auto-lock encrypted notes after inactivity</p>
            </div>
            <Select
              value={timeoutMs.toString()}
              onValueChange={(value) => setSessionTimeout(parseInt(value, 10) as SessionTimeoutMs)}
            >
              <SelectTrigger className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(SESSION_TIMEOUT_OPTIONS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Editor</CardTitle>
          <CardDescription>Configure editor behavior</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Auto Save</Label>
              <p className="text-sm text-muted-foreground">Automatically save changes at intervals</p>
            </div>
            <Switch checked={autoSaveEnabled} onCheckedChange={setAutoSaveEnabled} />
          </div>

          {autoSaveEnabled && (
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>Auto Save Interval</Label>
                <p className="text-sm text-muted-foreground">How often to save unsaved changes</p>
              </div>
              <Select
                value={autoSaveInterval.toString()}
                onValueChange={(value) => setAutoSaveInterval(parseInt(value, 10) as AutoSaveIntervalMs)}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(AUTO_SAVE_INTERVALS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SyncTab() {
  const {
    config: storedConfig,
    isLoading: configLoading,
    error: configError,
    isConnected,
    saveConfig,
    testConnection,
    connect,
    deleteConfig,
  } = useR2Config();

  const { syncSettings, syncState, isSyncing, error: syncError, saveSyncSettings, syncNow } = useSync();

  const [r2Config, setR2Config] = useState({
    accountId: "",
    accessKeyId: "",
    secretAccessKey: "",
    bucketName: "",
  });
  const [showSecrets, setShowSecrets] = useState({ accessKeyId: false, secretAccessKey: false });
  const [testStatus, setTestStatus] = useState<"idle" | "testing" | "success" | "error">("idle");
  const [testMessage, setTestMessage] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "success" | "error">("idle");

  useEffect(() => {
    if (storedConfig) {
      setR2Config({
        accountId: storedConfig.account_id,
        accessKeyId: storedConfig.access_key_id,
        secretAccessKey: storedConfig.secret_access_key,
        bucketName: storedConfig.bucket_name,
      });
    }
  }, [storedConfig]);

  const handleConfigChange = (key: keyof typeof r2Config, value: string) => {
    setR2Config((prev) => ({ ...prev, [key]: value }));
    setTestStatus("idle");
    setTestMessage(null);
  };

  const handleTestConnection = async () => {
    if (!r2Config.accountId || !r2Config.accessKeyId || !r2Config.secretAccessKey || !r2Config.bucketName) {
      setTestStatus("error");
      setTestMessage("Please fill in all required fields");
      return;
    }
    setTestStatus("testing");
    setTestMessage(null);
    try {
      const configToTest: R2Config = {
        account_id: r2Config.accountId,
        access_key_id: r2Config.accessKeyId,
        secret_access_key: r2Config.secretAccessKey,
        bucket_name: r2Config.bucketName,
      };
      const success = await testConnection(configToTest);
      if (success) {
        setTestStatus("success");
        setTestMessage("Connection successful!");
      } else {
        setTestStatus("error");
        setTestMessage("Connection failed. Please check your credentials.");
      }
    } catch (err) {
      setTestStatus("error");
      setTestMessage(err instanceof Error ? err.message : "Connection test failed");
    }
  };

  const handleSaveConfig = async () => {
    if (!r2Config.accountId || !r2Config.accessKeyId || !r2Config.secretAccessKey || !r2Config.bucketName) {
      setSaveStatus("error");
      return;
    }
    setSaveStatus("saving");
    try {
      const configToSave: R2Config = {
        account_id: r2Config.accountId,
        access_key_id: r2Config.accessKeyId,
        secret_access_key: r2Config.secretAccessKey,
        bucket_name: r2Config.bucketName,
      };
      await saveConfig(configToSave);
      await connect();
      setSaveStatus("success");
      setTimeout(() => setSaveStatus("idle"), 2000);
    } catch {
      setSaveStatus("error");
    }
  };

  const handleSyncNow = async () => {
    try {
      await syncNow();
    } catch (err) {
      console.error("Sync failed:", err);
    }
  };

  const handleSyncSettingChange = async (key: keyof SyncSettings, value: boolean | ConflictResolution) => {
    if (!syncSettings) return;
    const newSettings: SyncSettings = { ...syncSettings, [key]: value };
    try {
      await saveSyncSettings(newSettings);
    } catch (err) {
      console.error("Failed to save sync settings:", err);
    }
  };

  const handleDeleteConfig = async () => {
    if (confirm("Are you sure you want to delete your R2 configuration?")) {
      try {
        await deleteConfig();
        setR2Config({ accountId: "", accessKeyId: "", secretAccessKey: "", bucketName: "" });
        setTestStatus("idle");
        setTestMessage(null);
      } catch (err) {
        console.error("Failed to delete config:", err);
      }
    }
  };

  const formatLastSync = () => {
    if (!syncState?.last_full_sync) return "Never";
    const date = new Date(syncState.last_full_sync);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins} minute${diffMins > 1 ? "s" : ""} ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
    return date.toLocaleDateString();
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Cloud className="h-5 w-5" />
            Cloudflare R2 Configuration
          </CardTitle>
          <CardDescription>Connect to your R2 bucket for cloud sync</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {(configError || syncError || testMessage) && (
            <div
              className={`p-3 rounded-md text-sm ${
                testStatus === "success"
                  ? "bg-green-500/10 text-green-500 border border-green-500/30"
                  : "bg-destructive/10 text-destructive border border-destructive/30"
              }`}
            >
              {testMessage || configError || syncError}
            </div>
          )}

          <div className="space-y-2">
            <Label>Account ID</Label>
            <Input
              placeholder="Enter your Cloudflare Account ID"
              value={r2Config.accountId}
              onChange={(e) => handleConfigChange("accountId", e.target.value)}
              disabled={configLoading}
            />
          </div>

          <div className="space-y-2">
            <Label>Access Key ID</Label>
            <div className="relative">
              <Input
                type={showSecrets.accessKeyId ? "text" : "password"}
                placeholder="Enter your R2 Access Key ID"
                value={r2Config.accessKeyId}
                onChange={(e) => handleConfigChange("accessKeyId", e.target.value)}
                disabled={configLoading}
                className="pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-full"
                onClick={() => setShowSecrets((prev) => ({ ...prev, accessKeyId: !prev.accessKeyId }))}
              >
                {showSecrets.accessKeyId ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Secret Access Key</Label>
            <div className="relative">
              <Input
                type={showSecrets.secretAccessKey ? "text" : "password"}
                placeholder="Enter your R2 Secret Access Key"
                value={r2Config.secretAccessKey}
                onChange={(e) => handleConfigChange("secretAccessKey", e.target.value)}
                disabled={configLoading}
                className="pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-full"
                onClick={() => setShowSecrets((prev) => ({ ...prev, secretAccessKey: !prev.secretAccessKey }))}
              >
                {showSecrets.secretAccessKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Bucket Name</Label>
            <Input
              placeholder="Enter your R2 Bucket name"
              value={r2Config.bucketName}
              onChange={(e) => handleConfigChange("bucketName", e.target.value)}
              disabled={configLoading}
            />
          </div>

          <div className="flex gap-2 pt-2">
            <Button onClick={handleTestConnection} disabled={configLoading || testStatus === "testing"} className="flex-1">
              {testStatus === "testing" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Test Connection
            </Button>
            <Button
              onClick={handleSaveConfig}
              disabled={configLoading || saveStatus === "saving"}
              variant={saveStatus === "success" ? "default" : "secondary"}
              className="flex-1"
            >
              {saveStatus === "saving" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {saveStatus === "success" ? "Saved!" : "Save Config"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Sync Status</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className={`h-3 w-3 rounded-full ${
                  isSyncing ? "bg-primary animate-pulse" : isConnected ? "bg-green-500" : "bg-muted"
                }`}
              />
              <div>
                <p className="text-sm font-medium">
                  {isSyncing ? "Syncing..." : isConnected ? "Connected" : "Not Connected"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {isConnected ? `Last synced: ${formatLastSync()}` : "Configure R2 credentials above"}
                </p>
              </div>
            </div>
            {isConnected && (
              <Button onClick={handleSyncNow} disabled={isSyncing} size="sm">
                {isSyncing && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Sync Now
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Sync Options</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Auto Upload on Save</Label>
              <p className="text-sm text-muted-foreground">Upload to R2 when saving notes</p>
            </div>
            <Switch
              checked={syncSettings?.auto_upload_on_save ?? true}
              onCheckedChange={(checked) => handleSyncSettingChange("auto_upload_on_save", checked)}
            />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Keep Local Backup</Label>
              <p className="text-sm text-muted-foreground">Maintain local copies of all notes</p>
            </div>
            <Switch
              checked={syncSettings?.keep_local_backup ?? true}
              onCheckedChange={(checked) => handleSyncSettingChange("keep_local_backup", checked)}
            />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Conflict Resolution</Label>
              <p className="text-sm text-muted-foreground">When local and remote differ</p>
            </div>
            <Select
              value={syncSettings?.conflict_resolution ?? "AskMe"}
              onValueChange={(value) => handleSyncSettingChange("conflict_resolution", value as ConflictResolution)}
            >
              <SelectTrigger className="w-[150px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="AskMe">Ask me</SelectItem>
                <SelectItem value="KeepLocal">Keep local</SelectItem>
                <SelectItem value="KeepRemote">Keep remote</SelectItem>
                <SelectItem value="KeepBoth">Keep both</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card className="border-destructive/50">
        <CardHeader>
          <CardTitle className="text-base text-destructive">Danger Zone</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Delete R2 Configuration</Label>
              <p className="text-sm text-muted-foreground">Remove stored credentials and disconnect</p>
            </div>
            <Button variant="destructive" size="sm" onClick={handleDeleteConfig} disabled={!storedConfig}>
              Delete
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
