import { windowsSender } from "../lib/windows-alerts";
windowsSender("test")
  .then((method) =>
    console.log(
      `Test submitted using ${method === "balloon" ? "a temporary Windows tray balloon" : "a Windows PowerShell toast"}. Check Action Center or the notification area.`,
    ),
  )
  .catch(() => {
    console.error(
      "Windows notification test failed. Check Windows PowerShell notification settings.",
    );
    process.exitCode = 1;
  });
