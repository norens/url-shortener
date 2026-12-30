export type ProfileRow = { id: string; plan: string; links_limit: number };
export type UrlRow = {
  id: string;
  user_id: string | null;
  short_code: string;
  long_url: string;
  title: string | null;
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
};
export type ClickTotalRow = { short_code: string; total_clicks: number };
export type ScanRow = Record<string, unknown> & { short_code: string };
export type FakeDb = {
  profiles: ProfileRow[];
  urls: UrlRow[];
  click_totals: ClickTotalRow[];
  url_scans: ScanRow[];
  monthlyClicks: Record<string, number>;
};

type Row = Record<string, unknown>;
type Table = "profiles" | "urls" | "click_totals" | "url_scans";
type Op = "select" | "insert" | "update";

export function emptyDb(): FakeDb {
  return {
    profiles: [],
    urls: [],
    click_totals: [],
    url_scans: [],
    monthlyClicks: {},
  };
}

const notFound = { code: "PGRST116", message: "No rows" };

class Builder implements PromiseLike<unknown> {
  private op: Op = "select";
  private payload: Row = {};
  private filters: ((r: Row) => boolean)[] = [];
  private orderBy: { col: string; asc: boolean } | null = null;
  private window: [number, number] | null = null;
  private wantsCount = false;
  private head = false;
  private returning = true;
  private one = false;
  private embed = false;

  constructor(
    private db: FakeDb,
    private table: Table,
  ) {}

  select(cols?: string, opts?: { count?: string; head?: boolean }) {
    this.embed = !!cols?.includes("click_totals(");
    this.wantsCount = !!opts?.count;
    this.head = !!opts?.head;
    this.returning = true;
    return this;
  }

  insert(row: Row) {
    this.op = "insert";
    this.payload = row;
    this.returning = false;
    return this;
  }

  update(values: Row) {
    this.op = "update";
    this.payload = values;
    this.returning = false;
    return this;
  }

  eq(col: string, value: unknown) {
    this.filters.push((r) => r[col] === value);
    return this;
  }

  gte(col: string, value: string) {
    this.filters.push((r) => String(r[col]) >= value);
    return this;
  }

  or(expr: string) {
    const term = /(\w+)\.ilike\."((?:\\.|[^"\\])*)"(?:,|$)/gy;
    const terms = [...expr.matchAll(term)];
    if (terms.map((t) => t[0]).join("") !== expr)
      throw new Error(`Unparsable or() filter: ${expr}`);
    const unquote = (v: string) => v.replace(/\\(.)/g, "$1");
    const needles = terms.map(([, col, value]) => ({
      col,
      needle: unquote(unquote(value).slice(1, -1)).toLowerCase(),
    }));
    this.filters.push((r) =>
      needles.some((t) =>
        String(r[t.col] ?? "")
          .toLowerCase()
          .includes(t.needle),
      ),
    );
    return this;
  }

  order(col: string, opts: { ascending: boolean }) {
    this.orderBy = { col, asc: opts.ascending };
    return this;
  }

  range(from: number, to: number) {
    this.window = [from, to];
    return this;
  }

  single() {
    this.one = true;
    return this;
  }

  // biome-ignore lint/suspicious/noThenProperty: the builder must be awaitable like supabase-js
  then<R1 = unknown, R2 = never>(
    onfulfilled?: ((value: unknown) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }

  private run() {
    const rows = this.db[this.table] as Row[];
    if (this.op === "insert") {
      const row: Row = {
        ...(this.table === "urls"
          ? {
              id: crypto.randomUUID(),
              title: null,
              is_active: true,
              expires_at: null,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            }
          : this.table === "url_scans"
            ? { scanned_at: new Date().toISOString() }
            : {}),
        ...this.payload,
      };
      rows.push(row);
      if (this.table === "urls") {
        this.db.click_totals.push({
          short_code: row.short_code as string,
          total_clicks: 0,
        });
      }
      return this.finish(this.returning ? [row] : [], null);
    }

    let matched = rows.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      for (const r of matched) {
        const before = r.short_code;
        Object.assign(r, this.payload);
        if (this.table === "urls" && r.short_code !== before) {
          for (const child of [...this.db.click_totals, ...this.db.url_scans]) {
            if (child.short_code === before)
              child.short_code = r.short_code as string;
          }
        }
      }
      return this.finish(this.returning ? matched : [], null);
    }

    const total = matched.length;
    if (this.orderBy) {
      const { col, asc } = this.orderBy;
      matched = [...matched].sort((a, b) => {
        const x = String(a[col] ?? "");
        const y = String(b[col] ?? "");
        return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1);
      });
    }
    if (this.window)
      matched = matched.slice(this.window[0], this.window[1] + 1);
    if (this.embed) {
      matched = matched.map((r) => ({
        ...r,
        click_totals:
          this.db.click_totals.find((t) => t.short_code === r.short_code) ??
          null,
      }));
    }
    return this.finish(
      this.head ? [] : matched,
      this.wantsCount ? total : null,
    );
  }

  private finish(rows: Row[], count: number | null) {
    if (this.one) {
      return rows.length
        ? { data: rows[0], error: null, count }
        : { data: null, error: notFound, count };
    }
    const hasData = this.op === "select" ? !this.head : this.returning;
    return { data: hasData ? rows : null, error: null, count };
  }
}

function tally(values: string[]) {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts]
    .map(([value, clicks]) => ({ value, clicks }))
    .sort(
      (a, b) =>
        b.clicks - a.clicks ||
        (a.value < b.value ? -1 : a.value > b.value ? 1 : 0),
    );
}

function refererHost(referer: unknown) {
  if (typeof referer !== "string" || !referer.includes("://")) return "";
  if (!URL.canParse(referer)) return "";
  return new URL(referer).hostname.toLowerCase().replace(/^www\./, "");
}

function linkAnalytics(
  db: FakeDb,
  code: string,
  since: string | null,
  hourly: boolean,
) {
  const at = (s: ScanRow) => String(s.scanned_at ?? "");
  const all = db.url_scans.filter((s) => s.short_code === code);
  const scans = all.filter((s) => !since || at(s) >= since);
  const present = (field: string) =>
    scans.map((s) => s[field]).filter((v): v is string => !!v);
  return {
    period_clicks: scans.length,
    earliest_scan_at: all.length ? all.map(at).sort()[0] : null,
    buckets: tally(scans.map((s) => at(s).slice(0, hourly ? 13 : 10)))
      .map(({ value, clicks }) => ({ key: value, clicks }))
      .sort((a, b) => (a.key < b.key ? -1 : 1)),
    top_countries: tally(present("country")).slice(0, 10),
    top_cities: tally(present("city")).slice(0, 10),
    top_referers: tally(scans.map((s) => refererHost(s.referer))).slice(0, 10),
    devices: tally(scans.map((s) => String(s.device_type ?? "unknown"))),
    recent_scans: [...scans]
      .sort((a, b) => (at(a) < at(b) ? 1 : at(a) > at(b) ? -1 : 0))
      .slice(0, 10),
  };
}

export function createFakeSupabase(db: FakeDb, tokens: Record<string, string>) {
  return {
    from: (table: string) => new Builder(db, table as Table),
    rpc: (fn: string, args: Record<string, string>) => {
      if (fn === "increment_clicks") {
        const row = db.click_totals.find((t) => t.short_code === args.code);
        if (row) row.total_clicks++;
        return Promise.resolve({ data: null, error: null });
      }
      if (fn === "count_user_monthly_clicks") {
        return Promise.resolve({
          data: db.monthlyClicks[args.p_user_id] ?? 0,
          error: null,
        });
      }
      if (fn === "get_link_analytics") {
        const { p_code, p_since, p_hourly } = args as unknown as {
          p_code: string;
          p_since: string | null;
          p_hourly: boolean;
        };
        return Promise.resolve({
          data: linkAnalytics(db, p_code, p_since, p_hourly),
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: { message: "unknown rpc" } });
    },
    auth: {
      getUser: (token: string) => {
        const id = tokens[token];
        return Promise.resolve(
          id
            ? { data: { user: { id } }, error: null }
            : { data: { user: null }, error: { message: "invalid" } },
        );
      },
    },
  };
}
