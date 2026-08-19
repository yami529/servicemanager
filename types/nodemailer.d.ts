declare module 'nodemailer' {
  export interface Transporter {
    sendMail(mailOptions: any): Promise<any>;
    verify(callback?: (error: Error | null, success?: boolean) => void): Promise<boolean>;
    [key: string]: any;
  }

  export interface SendMailOptions {
    from?: string;
    to?: string | string[];
    cc?: string | string[];
    bcc?: string | string[];
    subject?: string;
    text?: string;
    html?: string;
    [key: string]: any;
  }

  export function createTransport(options: any): Transporter;
  export function createTestAccount(callback?: (err: Error | null, account: any) => void): Promise<any>;
  export function getTestMessageUrl(info: any): string | false;

  const nodemailer: {
    createTransport: typeof createTransport;
    createTestAccount: typeof createTestAccount;
    getTestMessageUrl: typeof getTestMessageUrl;
    [key: string]: any;
  };
  export default nodemailer;
}
