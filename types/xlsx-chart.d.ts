declare module "xlsx-chart" {
  interface XLSXChartOptions {
    chart?: string;
    titles?: string[];
    fields?: string[];
    data?: Record<string, Record<string, number>>;
    type?: string;
    charts?: XLSXChartOptions[];
    [key: string]: any;
  }

  class XLSXChart {
    generate(opts: XLSXChartOptions, cb: (err: any, data: any) => void): void;
    writeFile(opts: XLSXChartOptions, cb: (err: any) => void): void;
  }

  export = XLSXChart;
}
