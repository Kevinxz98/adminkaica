import { Component, Input, OnChanges } from '@angular/core';
import { NgApexchartsModule } from 'ng-apexcharts';
import type {
  ApexAxisChartSeries,
  ApexChart,
  ApexDataLabels,
  ApexFill,
  ApexGrid,
  ApexLegend,
  ApexMarkers,
  ApexPlotOptions,
  ApexResponsive,
  ApexStroke,
  ApexTooltip,
  ApexXAxis,
  ApexYAxis,
} from 'ng-apexcharts';

interface DayStat {
  date: string;
  interactions: number;
  tokens_used: number;
}

interface ChartConfig {
  series: ApexAxisChartSeries;
  chart: ApexChart;
  xaxis: ApexXAxis;
  yaxis: ApexYAxis[];
  plotOptions: ApexPlotOptions;
  dataLabels: ApexDataLabels;
  stroke: ApexStroke;
  fill: ApexFill;
  markers: ApexMarkers;
  colors: string[];
  grid: ApexGrid;
  tooltip: ApexTooltip;
  legend: ApexLegend;
  responsive: ApexResponsive[];
}

const fmt = (n: number) => (Number(n) || 0).toLocaleString('es-CO');

@Component({
  selector: 'app-chart-agent',
  imports: [NgApexchartsModule],
  templateUrl: './chart-agent.html',
  styleUrl: './chart-agent.scss',
})
export class ChartAgent implements OnChanges {
  /** Respuesta de /statistics/{key}/seven-days */
  @Input() chatbotStats: any;

  days: DayStat[] = [];
  options: ChartConfig | null = null;
  totalMessages = 0;
  totalTokens = 0;
  avgPerDay = 0;
  busiest: { label: string; count: number } | null = null;
  period = '';

  readonly fmt = fmt;

  ngOnChanges(): void {
    const raw: DayStat[] = this.chatbotStats?.data?.daily_stats ?? [];
    this.days = [...raw]
      .map((d) => ({ date: d.date, interactions: Number(d.interactions) || 0, tokens_used: Number(d.tokens_used) || 0 }))
      .sort((a, b) => a.date.localeCompare(b.date));

    this.totalMessages = this.days.reduce((t, d) => t + d.interactions, 0);
    this.totalTokens = this.days.reduce((t, d) => t + d.tokens_used, 0);
    this.avgPerDay = this.days.length ? Math.round((this.totalMessages / this.days.length) * 10) / 10 : 0;

    const top = this.days.reduce<DayStat | null>((best, d) => (!best || d.interactions > best.interactions ? d : best), null);
    this.busiest = top && top.interactions > 0 ? { label: this.dayLabel(top.date, true), count: top.interactions } : null;

    const p = this.chatbotStats?.data?.period;
    this.period = p ? `${this.shortDate(p.start_date)} – ${this.shortDate(p.end_date)}` : '';

    this.options = this.days.length ? this.buildOptions() : null;
  }

  private buildOptions(): ChartConfig {
    const css = getComputedStyle(document.documentElement);
    const primary = this.rgb(css.getPropertyValue('--primary-rgb'), '#2563EB');
    const muted = css.getPropertyValue('--text-muted').trim() || '#8c9097';
    const border = css.getPropertyValue('--default-border').trim() || '#e5e7eb';

    return {
      series: [
        { name: 'Mensajes', type: 'column', data: this.days.map((d) => d.interactions) },
        { name: 'Tokens', type: 'line', data: this.days.map((d) => d.tokens_used) },
      ],
      chart: {
        type: 'line',
        height: 300,
        fontFamily: 'inherit',
        toolbar: { show: false },
        zoom: { enabled: false },
        animations: { speed: 400 },
      },
      colors: [primary, '#F59E0B'],
      plotOptions: { bar: { columnWidth: '45%', borderRadius: 6, borderRadiusApplication: 'end' } },
      dataLabels: { enabled: false },
      stroke: { width: [0, 3], curve: 'smooth' },
      fill: { opacity: [0.9, 1] },
      markers: { size: [0, 4], strokeWidth: 2, hover: { size: 6 } },
      xaxis: {
        categories: this.days.map((d) => this.dayLabel(d.date)),
        labels: { style: { colors: muted, fontSize: '11px' } },
        axisBorder: { show: false },
        axisTicks: { show: false },
      },
      yaxis: [
        {
          seriesName: 'Mensajes',
          min: 0,
          forceNiceScale: true,
          labels: { style: { colors: muted }, formatter: (v: number) => fmt(Math.round(v)) },
          title: { text: 'Mensajes', style: { color: muted, fontWeight: 500 } },
        },
        {
          seriesName: 'Tokens',
          opposite: true,
          min: 0,
          forceNiceScale: true,
          labels: { style: { colors: muted }, formatter: (v: number) => this.compact(v) },
          title: { text: 'Tokens', style: { color: muted, fontWeight: 500 } },
        },
      ],
      grid: { borderColor: border, strokeDashArray: 4, padding: { left: 4, right: 4 } },
      tooltip: {
        shared: true,
        intersect: false,
        x: { formatter: (_: number, o?: any) => this.dayLabel(this.days[o?.dataPointIndex]?.date, true) },
        y: { formatter: (v: number) => fmt(v) },
      },
      legend: { position: 'top', horizontalAlign: 'right', fontSize: '12px', markers: { size: 5 } } as ApexLegend,
      responsive: [
        {
          breakpoint: 576,
          options: {
            chart: { height: 240 },
            yaxis: [
              { seriesName: 'Mensajes', min: 0, labels: { formatter: (v: number) => fmt(Math.round(v)) } },
              { seriesName: 'Tokens', opposite: true, min: 0, show: false },
            ],
            legend: { horizontalAlign: 'left' },
          },
        },
      ],
    };
  }

  private dayLabel(date: string | undefined, long = false): string {
    if (!date) return '';
    const [y, m, d] = date.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const today = new Date();
    const diff = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - dt.getTime()) / 86400000);
    if (diff === 0) return 'Hoy';
    if (diff === 1) return 'Ayer';
    const label = long
      ? dt.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'short' })
      : dt.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric' });
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  private shortDate(date: string): string {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
  }

  private compact(v: number): string {
    if (v >= 1_000_000) return `${Math.round(v / 100_000) / 10} M`;
    if (v >= 1000) return `${Math.round(v / 100) / 10} k`;
    return String(Math.round(v));
  }

  private rgb(value: string, fallback: string): string {
    const parts = value.split(',').map((x) => parseInt(x.trim(), 10));
    return parts.length === 3 && parts.every((n) => !isNaN(n)) ? `rgb(${parts.join(',')})` : fallback;
  }
}
