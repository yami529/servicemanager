export const notificationLog = {
  title: "Notification Log",
  subtitle: "View notification delivery history by channel",
  channels: {
    push: "Push",
    sms: "SMS",
    email: "Email",
  },
  stats: {
    total: "Total Attempted",
    sent: "Successful",
    failed: "Failed",
    viewDetails: "View details",
  },
  filters: {
    status: "Status",
    allStatuses: "All statuses",
    searchPush: "Search title or body",
    searchSMS: "Search MSISDN or message",
    searchEmail: "Search recipient or subject",
  },
  columns: {
    time: "Time",
    type: "Type",
    title: "Title",
    subject: "Subject",
    recipient: "Recipient",
    msisdn: "MSISDN",
    message: "Message",
    status: "Status",
    attempts: "Attempts",
    failureReason: "Failure reason",
  },
};
