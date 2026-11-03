// Only a test double. This does not execute SQL, Auth or PostgreSQL RLS.
export function createPlannerMemoryClient({
  read,
  write,
  delay = 0,
  fail,
  pageLimit = Infinity,
  onCall,
}) {
  return {
    from(table) {
      if (
        ![
          "subjects",
          "study_tasks",
          "exams",
          "subject_topics",
          "study_availability",
          "availability_overrides",
        ].includes(table)
      )
        throw new Error("Unsupported test table");
      let operation = "select",
        payload,
        conflict,
        page,
        single = false;
      const ranges = [];
      const filters = [],
        orders = [];
      const builder = {
        select() {
          return builder;
        },
        eq(field, value) {
          filters.push([field, value]);
          return builder;
        },
        range(from, to) {
          page = { from, to };
          return builder;
        },
        gte(field, value) {
          ranges.push([field, value, "gte"]);
          return builder;
        },
        lte(field, value) {
          ranges.push([field, value, "lte"]);
          return builder;
        },
        upsert(value, options) {
          operation = "upsert";
          payload = value;
          conflict = options.onConflict.split(",");
          return builder;
        },
        order(field, options = {}) {
          orders.push([field, options]);
          return builder;
        },
        insert(value) {
          operation = "insert";
          payload = value;
          return builder;
        },
        update(value) {
          operation = "update";
          payload = value;
          return builder;
        },
        delete() {
          operation = "delete";
          return builder;
        },
        single() {
          single = true;
          return builder;
        },
        then(resolve, reject) {
          return execute().then(resolve, reject);
        },
      };
      async function execute() {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        onCall?.({ table, operation, payload, page, filters });
        const failure = fail?.({ table, operation, payload, page, filters });
        if (failure) return { data: null, error: { message: failure } };
        const db = read();
        let data = db[table].filter(
          (row) =>
            filters.every(([field, value]) => row[field] === value) &&
            ranges.every(([field, value, kind]) =>
              kind === "gte" ? row[field] >= value : row[field] <= value,
            ),
        );
        const error = (message) => ({ data: null, error: { message } });
        if (operation !== "select" && payload?.title === "ERROR DE PRUEBA")
          return error("Simulated write failure");
        if (table === "study_tasks" && ["insert", "update"].includes(operation)) {
          for (const row of operation === "insert"
            ? [payload]
            : data.map((row) => ({ ...row, ...payload }))) {
            for (const [field, target] of [
              ["topic_id", "subject_topics"],
              ["exam_id", "exams"],
            ]) {
              if (
                row[field] &&
                !db[target].some(
                  (parent) =>
                    parent.id === row[field] &&
                    parent.user_id === row.user_id &&
                    parent.subject_id === row.subject_id,
                )
              )
                return error("violates foreign key constraint");
            }
          }
        }
        if (operation === "upsert") {
          const existing = db[table].find((row) =>
            conflict.every((field) => row[field] === payload[field]),
          );
          if (existing) {
            Object.assign(existing, payload, { updated_at: new Date().toISOString() });
            data = [existing];
          } else {
            const row = {
              id: crypto.randomUUID(),
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              ...payload,
            };
            db[table].push(row);
            data = [row];
          }
        }
        if (operation === "insert") {
          const timestamp = new Date().toISOString();
          const row = {
            id: crypto.randomUUID(),
            created_at: timestamp,
            updated_at: timestamp,
            estimated_minutes: 30,
            completed_minutes: 0,
            status: "pending",
            topic_id: null,
            exam_id: null,
            deadline: null,
            importance: 3,
            difficulty: 3,
            mastery_level: null,
            position: 0,
            ...payload,
          };
          db[table].push(row);
          data = [row];
        }
        if (operation === "update")
          data.forEach((row) =>
            Object.assign(row, payload, { updated_at: new Date().toISOString() }),
          );
        if (operation === "delete") {
          const field = table === "exams" ? "exam_id" : "topic_id";
          if (
            ["exams", "subject_topics"].includes(table) &&
            data.some((row) => db.study_tasks.some((task) => task[field] === row.id))
          )
            return error("violates foreign key constraint");
          db[table] = db[table].filter((row) => !data.includes(row));
        }
        data.sort((a, b) => {
          for (const [field, options] of orders) {
            if (a[field] === b[field]) continue;
            if (a[field] == null) return options.nullsFirst === false ? 1 : -1;
            if (b[field] == null) return options.nullsFirst === false ? -1 : 1;
            return (a[field] < b[field] ? -1 : 1) * (options.ascending === false ? -1 : 1);
          }
          return 0;
        });
        if (operation === "select") {
          const start = page?.from ?? 0;
          const size = Math.min(page ? page.to - page.from + 1 : Infinity, pageLimit);
          data = data.slice(start, start + size);
        }
        if (operation !== "select") write(db);
        return single && !data[0]
          ? error("No visible row")
          : { data: structuredClone(single ? data[0] : data), error: null };
      }
      return builder;
    },
  };
}
