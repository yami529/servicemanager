import * as echarts from "echarts";
import sharp from "sharp";
import { ChartConfig } from "@/lib/reports/definitions";
import { buildOption } from "./build-option";

export async function renderChartToPNG(
  rows: Record<string, unknown>[],
  config: ChartConfig,
  width = 800,
  height = 450
): Promise<Buffer> {
  const option = buildOption(rows, config);
  const chart = echarts.init(null, null, {
    renderer: "svg",
    ssr: true,
    width,
    height,
  });
  chart.setOption(option);
  const svgString = chart.renderToSVGString();
  chart.dispose();

  return sharp(Buffer.from(svgString)).png().toBuffer();
}
