const mode = process.argv[2] ?? "ui";

switch (mode) {
  case "ui":
    await import("../build/index.js");
    break;
  case "healthcheck": {
    const port = process.env.PORT || "3000";
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`);
      process.exit(response.ok ? 0 : 1);
    } catch {
      process.exit(1);
    }
    break;
  }
  default:
    console.error(`Unknown contfu-ui mode: ${mode}`);
    process.exit(1);
}
