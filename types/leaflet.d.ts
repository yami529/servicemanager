declare namespace L {
  interface Map {
    remove(): void;
    setView(center: LatLngExpression, zoom: number, options?: any): this;
    on(event: string, handler: (...args: any[]) => void): this;
    off(event: string, handler?: (...args: any[]) => void): this;
    [key: string]: any;
  }

  interface Marker {
    setLatLng(latLng: LatLngExpression): this;
    addTo(map: Map): this;
    remove(): this;
    on(event: string, handler: (...args: any[]) => void): this;
    [key: string]: any;
  }

  interface Icon {
    Default: {
      prototype: any;
      mergeOptions(options: any): void;
      [key: string]: any;
    };
    [key: string]: any;
  }

  interface LeafletMouseEvent {
    latlng: LatLng;
    [key: string]: any;
  }

  type LatLngExpression = [number, number] | { lat: number; lng: number } | LatLng;

  interface LatLng {
    lat: number;
    lng: number;
  }

  function map(element: HTMLElement | string, options?: any): Map;
  function marker(latLng: LatLngExpression, options?: any): Marker;
  function tileLayer(urlTemplate: string, options?: any): any;
  function icon(options: any): Icon;

  const Icon: {
    Default: {
      prototype: any;
      mergeOptions(options: any): void;
      [key: string]: any;
    };
    [key: string]: any;
  };
}

declare module 'leaflet' {
  export = L;
}
