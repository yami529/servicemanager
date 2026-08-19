declare module "xlsx-populate" {
  interface Cell {
    value(): any;
    value(val: any): Cell;
    style(name: string): any;
    style(name: string, value: any): Cell;
    style(styles: Record<string, any>): Cell;
  }

  interface Sheet {
    name(): string;
    cell(ref: string): Cell;
    cell(row: number, col: number): Cell;
    addSheet(name: string): Sheet;
  }

  interface Workbook {
    sheet(name: string): Sheet | undefined;
    sheet(index: number): Sheet | undefined;
    addSheet(name: string): Sheet;
    sheets(): Sheet[];
    outputAsync(): Promise<Buffer>;
    toFileAsync(path: string): Promise<void>;
  }

  function fromDataAsync(data: Buffer): Promise<Workbook>;
  function fromBlankAsync(): Promise<Workbook>;
  function fromFileAsync(path: string): Promise<Workbook>;

  export = {
    fromDataAsync,
    fromBlankAsync,
    fromFileAsync,
  };
}
