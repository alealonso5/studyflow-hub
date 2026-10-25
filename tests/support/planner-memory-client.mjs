// Only a test double. This does not execute SQL, Auth or PostgreSQL RLS.
export function createPlannerMemoryClient({ read, write, delay = 0 }) {
  return {
    from(table) {
      if (!["study_tasks", "exams", "subject_topics"].includes(table))
        throw new Error("Unsupported test table");
      let operation = "select",
        payload,
        single = false;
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
        const db = read();
        let data = db[table].filter((row) =>
          filters.every(([field, value]) => row[field] === value),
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
            table !== "study_tasks" &&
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
            return a[field] < b[field] ? -1 : 1;
          }
          return 0;
        });
        if (operation !== "select") write(db);
        return single && !data[0]
          ? error("No visible row")
          : { data: structuredClone(single ? data[0] : data), error: null };
      }
      return builder;
    },
  };
}
