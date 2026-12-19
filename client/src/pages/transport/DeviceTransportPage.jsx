import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import API from "../../services/authService";
import { clearSession, getSession } from "../../utils/authSession";

import TransportRequestForm from "../../features/transport/TransportRequestForm";
import TransportTaskCard from "../../features/transport/TransportTaskCard";

const errorText = (error) =>
  error.response?.data?.message ||
  "Cannot reach the server. Check the backend connection and retry.";

const emptyData = {
  tasks: [],
  options: [],
  staff: [],
  total: 0,
};

export default function DeviceTransportPage() {
  const navigate = useNavigate();
  const session = getSession();

  const role = session?.user?.role;
  const userId = session?.user?.id;

  const manager = ["Manager", "Admin"].includes(role);

  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("All");
  const [reload, setReload] = useState(0);

  const [data, setData] = useState({
    ...emptyData,
    key: "",
    error: "",
  });

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const key = `${userId}:${role}:${page}:${status}:${reload}`;
  const loading = data.key !== key;

  const onAuthError = useCallback(
    (error) => {
      if (error.response?.status === 401) {
        clearSession();
        navigate("/login", { replace: true });
      } else if (error.response?.status === 403) {
        setData({
          ...emptyData,
          key,
          error: errorText(error),
        });

        setNotice({
          severity: "error",
          text: errorText(error),
        });
      }
    },
    [key, navigate]
  );

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const config = {
          signal: controller.signal,
        };

        const [history, options, directory] = await Promise.all([
          API.get("/transport", {
            ...config,
            params: {
              page,
              limit: 10,
              status,
            },
          }),

          role === "Customer"
            ? API.get("/transport/options", config)
            : Promise.resolve({
                data: { options: [] },
              }),

          ["Manager", "Admin"].includes(role)
            ? API.get("/transport/staff", config)
            : Promise.resolve({
                data: { staff: [] },
              }),
        ]);

        if (controller.signal.aborted) return;

        const lastPage = Math.max(
          1,
          Math.ceil(history.data.total / 10)
        );

        if (page > lastPage) {
          setPage(lastPage);
          return;
        }

        setData({
          key,
          tasks: history.data.tasks,
          total: history.data.total,
          options: options.data.options,
          staff: directory.data.staff,
          error: "",
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        onAuthError(error);

        setData({
          ...emptyData,
          key,
          error: errorText(error),
        });
      }
    }

    load();

    return () => controller.abort();
  }, [key, page, status, role, onAuthError]);

  async function mutate(run, success, onSuccess) {
    setBusy(true);
    setNotice(null);

    try {
      await run();

      onSuccess?.();

      setNotice({
        severity: "success",
        text: success,
      });

      setReload((value) => value + 1);

      return { ok: true };
    } catch (error) {
      onAuthError(error);

      const message = errorText(error);

      setNotice({
        severity: "error",
        text: message,
      });

      return {
        ok: false,
        message,
      };
    } finally {
      setBusy(false);
    }
  }

  function requestTask(body, onSuccess) {
    return mutate(
      () => API.post("/transport", body),
      "Transport request submitted. The manager will assign Delivery Staff.",
      () => {
        setPage(1);
        onSuccess();
      }
    );
  }

  function actOnTask(task, action, details) {
    const body = {
      expectedVersion: task.__v,
      ...details,
    };

    const url = `/transport/${task._id}/${action}`;

    return mutate(
      () =>
        action === "assignment"
          ? API.patch(url, body)
          : API.post(url, body),

      action === "assignment"
        ? "Delivery Staff assignment saved."
        : action === "cancel"
          ? "Pending task cancelled; history retained."
          : task.type === "LoanCollection"
            ? "Loan collection completed. The device is awaiting F4 inspection."
            : "Physical handover recorded and task completed."
    );
  }

  return (
    <main className="repair-page">
      <div className="repair-page-header">
        <div>
          <h1>
            {role === "Customer"
              ? "Device pickup, delivery and collection"
              : manager
                ? "Transport management"
                : "My assigned transport tasks"}
          </h1>

          <p>
            Signed in as {session?.user?.fullName || "RepairLoop user"} (
            {role})
          </p>
        </div>
      </div>

      <div className="repair-form-grid">
        <Link to="/dashboard" className="repair-secondary-btn">
          Back to dashboard
        </Link>

        <button
          type="button"
          className="repair-secondary-btn"
          onClick={() => {
            clearSession();
            navigate("/login", { replace: true });
          }}
        >
          Sign out
        </button>
      </div>

      {notice && (
        <div
          className={
            notice.severity === "success"
              ? "repair-alert f4-alert-success"
              : "repair-alert f4-alert-error"
          }
          role="alert"
        >
          {notice.text}

          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </div>
      )}

      <div className="repair-list-card">
        <div className="repair-list-heading">
          <h2>Task controls</h2>
        </div>

        <div className="repair-form-grid">
          <button
            type="button"
            className="repair-refresh-btn"
            disabled={busy || loading}
            onClick={() => {
              setNotice(null);
              setReload((value) => value + 1);
            }}
          >
            Refresh tasks
          </button>

          <div className="repair-field">
            <label htmlFor="transport-status">
              Task status
            </label>

            <select
              id="transport-status"
              value={status}
              disabled={busy}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              {["All", "Pending", "Completed", "Cancelled"].map(
                (value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                )
              )}
            </select>
          </div>

          {manager && (
            <Link
              to="/loan-administration"
              className="repair-secondary-btn"
            >
              Loan issue and inspection
            </Link>
          )}
        </div>
      </div>

      {loading && (
        <div className="intake-loading" role="status">
          Loading transport tasks...
        </div>
      )}

      {!loading && data.error && (
        <div className="repair-alert f4-alert-error" role="alert">
          {data.error}
        </div>
      )}

      {!loading && !data.error && (
        <>
          {role === "Customer" && (
            <TransportRequestForm
              options={data.options}
              user={session.user}
              busy={busy}
              onRequest={requestTask}
              onAuthError={onAuthError}
            />
          )}

          {manager && !data.staff.length && (
            <div className="repair-alert f4-alert-info">
              No active Delivery Staff accounts are available. Create
              or activate one through shared account administration
              before assigning tasks.
            </div>
          )}

          <section>
            <div className="repair-page-header">
              <h2>
                {manager
                  ? "Transport task history"
                  : "My transport tasks"}
              </h2>
            </div>

            {!data.tasks.length && (
              <div className="intake-empty">
                {role === "Delivery Staff"
                  ? "No tasks assigned to your account match this status."
                  : "No transport tasks match this status."}
              </div>
            )}

            <div>
              {data.tasks.map((task) => (
                <TransportTaskCard
                  key={`${task._id}:${task.__v}`}
                  task={task}
                  role={role}
                  staff={data.staff}
                  busy={busy}
                  onAction={actOnTask}
                />
              ))}
            </div>
          </section>

          <div className="f4-pagination">
            <button
              type="button"
              className="repair-secondary-btn"
              disabled={busy || page === 1}
              onClick={() => setPage((value) => value - 1)}
            >
              Previous
            </button>

            <span>
              Page {page} of {Math.max(1, Math.ceil(data.total / 10))}{" "}
              · {data.total} task(s)
            </span>

            <button
              type="button"
              className="repair-secondary-btn"
              disabled={busy || page * 10 >= data.total}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </main>
  );
}