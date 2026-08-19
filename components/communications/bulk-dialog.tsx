"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Megaphone, Loader2, CheckCircle, AlertCircle } from "lucide-react";
import { toast } from "sonner";

type Channel = "SMS" | "EMAIL" | "BOTH";

export function BulkCommunicationDialog() {
  const [open, setOpen] = useState(false);
  const [channel, setChannel] = useState<Channel>("SMS");
  const [status, setStatus] = useState<string>("");
  const [userIds, setUserIds] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{
    totalUsers: number;
    smsSent: number;
    emailSent: number;
    errors?: { userId: number; error: string }[];
  } | null>(null);

  const handleSend = async () => {
    if (!body.trim()) {
      toast.error("Message body is required");
      return;
    }
    if ((channel === "EMAIL" || channel === "BOTH") && !subject.trim()) {
      toast.error("Subject is required for email");
      return;
    }

    setSending(true);
    setResult(null);

    try {
      const filter: Record<string, string> = {};
      if (status) filter.status = status;

      const payload: Record<string, any> = { channel, body: body.trim() };
      if (subject.trim()) payload.subject = subject.trim();
      if (Object.keys(filter).length > 0) payload.filter = filter;
      if (userIds.trim()) {
        payload.userIds = userIds
          .split(/[,\s]+/)
          .map((id) => parseInt(id, 10))
          .filter((n) => !isNaN(n));
      }

      const res = await fetch("/api/communications/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (json.success) {
        setResult(json.data);
        toast.success(`Sent to ${json.data.totalUsers} users`);
      } else {
        toast.error(json.error || "Failed to send");
      }
    } catch (err) {
      toast.error("Network error");
    } finally {
      setSending(false);
    }
  };

  const handleClose = () => {
    setOpen(false);
    setResult(null);
    setBody("");
    setSubject("");
    setStatus("");
    setUserIds("");
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Megaphone className="h-4 w-4 mr-1" />
          Bulk Communication
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Bulk Communication</DialogTitle>
          <DialogDescription>
            Send SMS or email to a group of users.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-3 py-4">
            <div className="flex items-center gap-2 text-green-600">
              <CheckCircle className="h-5 w-5" />
              <span className="font-medium">Message sent successfully</span>
            </div>
            <div className="text-sm space-y-1 text-muted-foreground">
              <p>Total users targeted: {result.totalUsers}</p>
              {result.smsSent > 0 && <p>SMS sent: {result.smsSent}</p>}
              {result.emailSent > 0 && <p>Emails sent: {result.emailSent}</p>}
            </div>
            {result.errors && result.errors.length > 0 && (
              <div className="text-sm text-red-600 space-y-1">
                <p className="font-medium">Errors ({result.errors.length}):</p>
                {result.errors.slice(0, 5).map((e, i) => (
                  <p key={i} className="text-xs">
                    User {e.userId}: {e.error}
                  </p>
                ))}
              </div>
            )}
            <DialogFooter>
              <Button onClick={handleClose}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Channel</Label>
              <Select
                value={channel}
                onValueChange={(v: Channel) => setChannel(v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SMS">SMS</SelectItem>
                  <SelectItem value="EMAIL">Email</SelectItem>
                  <SelectItem value="BOTH">Both SMS & Email</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Recipient filter</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger>
                  <SelectValue placeholder="All users (no filter)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All users</SelectItem>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="INACTIVE">Inactive</SelectItem>
                  <SelectItem value="BLOCKED">Blocked</SelectItem>
                  <SelectItem value="DEREGISTERED">Deregistered</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>
                Specific user IDs{" "}
                <span className="text-xs text-muted-foreground">
                  (comma-separated, overrides filter)
                </span>
              </Label>
              <Input
                placeholder="e.g. 1, 2, 3"
                value={userIds}
                onChange={(e) => setUserIds(e.target.value)}
              />
            </div>

            {(channel === "EMAIL" || channel === "BOTH") && (
              <div className="space-y-2">
                <Label>Subject</Label>
                <Input
                  placeholder="Email subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </div>
            )}

            <div className="space-y-2">
              <Label>Message body</Label>
              <Textarea
                placeholder="Type your message here..."
                rows={5}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </div>

            {sending && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Sending...
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button onClick={handleSend} disabled={sending}>
                {sending ? "Sending..." : "Send"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
