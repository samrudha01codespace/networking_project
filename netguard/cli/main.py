import typer
from rich.console import Console
from rich.table import Table
from rich.panel import Panel
from rich.text import Text
from rich.syntax import Syntax
from typing import Optional
from netguard.engine.reconciler import ReconciliationEngine
from netguard.engine.chaos import ChaosEngine

app = typer.Typer(help="NetGuard — Network Drift & Human Error Remediation CLI")
chaos_app = typer.Typer(help="Inject human error and rogue drift scenarios")
app.add_typer(chaos_app, name="chaos")

console = Console()
reconciler = ReconciliationEngine()
chaos = ChaosEngine(reconciler)


@app.command("scan")
def scan():
    """Scan all network devices for configuration drift against Git Source of Truth."""
    console.print(Panel.fit("[bold blue]NetGuard Fleet Scan[/bold blue] - Evaluating Desired vs. Running State", border_style="blue"))
    reports = reconciler.scan_all()

    table = Table(title="Network Infrastructure Drift Status", show_lines=True)
    table.add_column("Device ID", style="cyan", no_wrap=True)
    table.add_column("Hostname", style="bold")
    table.add_column("Type", style="magenta")
    table.add_column("Status", justify="center")
    table.add_column("Total Drifts", justify="right")
    table.add_column("Critical (Security Gap)", justify="right", style="bold red")
    table.add_column("High (Outage Risk)", justify="right", style="yellow")
    table.add_column("Medium / Low", justify="right", style="dim")

    for r in reports:
        if r.status == "SYNCED":
            status_text = Text("✔ SYNCED", style="bold green")
        elif r.status == "DRIFTED":
            status_text = Text("✖ DRIFTED", style="bold red")
        else:
            status_text = Text("? ERROR", style="yellow")

        table.add_row(
            r.device_id,
            r.hostname,
            r.device_type,
            status_text,
            str(r.total_drifts),
            str(r.critical_count) if r.critical_count > 0 else "-",
            str(r.high_count) if r.high_count > 0 else "-",
            str(r.medium_count + r.low_count) if (r.medium_count + r.low_count) > 0 else "-",
        )

    console.print(table)


@app.command("diff")
def show_diff(device_id: str):
    """Inspect detailed semantic drift and security impact for a specific device."""
    report = reconciler.scan_device(device_id)
    if report.status == "ERROR":
        console.print(f"[bold red]Error:[/] Device '{device_id}' not found.", style="red")
        raise typer.Exit(1)

    if report.status == "SYNCED":
        console.print(Panel(f"Device [bold green]{device_id}[/] is in full compliance with Git Source of Truth.", title="[green]No Drift Detected[/green]"))
        return

    console.print(Panel(f"[bold red]Drift Detected on {report.hostname} ({device_id})[/]\nTotal Discrepancies: {report.total_drifts} | Critical: {report.critical_count} | High: {report.high_count}", border_style="red"))

    for drift in report.drifts:
        sev_style = "bold red" if drift.severity == "CRITICAL" else ("yellow" if drift.severity == "HIGH" else "cyan")
        drift_panel_content = f"[bold]Summary:[/] {drift.summary}\n"
        drift_panel_content += f"[bold]Component:[/] {drift.component} | [bold]Action:[/] {drift.change_type}\n"
        drift_panel_content += f"[bold]Details:[/] {drift.detail}\n"
        if drift.security_impact:
            drift_panel_content += f"[bold {sev_style}]Impact:[/] {drift.security_impact}\n"
        if drift.remediation_command:
            drift_panel_content += f"[bold green]Suggested Remediation:[/] `{drift.remediation_command}`\n"

        console.print(Panel(drift_panel_content, title=f"[{sev_style}][{drift.severity}] {drift.id}[/]", border_style=sev_style))


@app.command("reconcile")
def reconcile(device_id: str, auto_approve: bool = typer.Option(False, "--yes", "-y", help="Bypass interactive confirmation")):
    """Reconcile device back to the Git Source of Truth baseline."""
    report = reconciler.scan_device(device_id)
    if report.status == "SYNCED":
        console.print(f"[bold green]Device {device_id} is already in sync with Source of Truth.[/]")
        return

    console.print(f"[bold yellow]Device {device_id} has {report.total_drifts} drift items.[/]")
    if not auto_approve:
        confirm = typer.confirm("Do you want to overwrite running configuration with Git Source of Truth?")
        if not confirm:
            console.print("[dim]Reconciliation cancelled by operator.[/]")
            raise typer.Abort()

    result = reconciler.reconcile_device(device_id, actor="CLI-Operator")
    if result.get("success"):
        console.print(f"[bold green]✔ Successfully reconciled {device_id}![/]")
    else:
        console.print(f"[bold red]✖ Failed to reconcile: {result.get('message')}[/]")


@chaos_app.command("list")
def list_chaos():
    """List available chaos scenarios to simulate rogue human errors."""
    scenarios = chaos.list_scenarios()
    table = Table(title="Available Drift Chaos Scenarios", show_lines=True)
    table.add_column("Key", style="cyan bold")
    table.add_column("Target Device", style="magenta")
    table.add_column("Title", style="bold")
    table.add_column("Description")

    for s in scenarios:
        table.add_row(s["key"], s["device_id"], s["title"], s["description"])

    console.print(table)


@chaos_app.command("inject")
def inject_chaos(scenario_key: str):
    """Inject a specific human error scenario into the network."""
    result = chaos.trigger_scenario(scenario_key)
    if result.get("success"):
        console.print(f"[bold red]✔ Injected Human Error:[/] {result.get('message')}")
        console.print("[yellow]Run `netguard scan` or `netguard diff <device>` to see the detected drift.[/]")
    else:
        console.print(f"[bold red]✖ Failed:[/] {result.get('message')}")


@app.command("audit")
def show_audit(limit: int = 20):
    """View the NetGuard audit trail and incident log."""
    events = reconciler.get_audit_events(limit=limit)
    table = Table(title="NetGuard Audit & Incident Trail", show_lines=True)
    table.add_column("Timestamp (UTC)", style="dim")
    table.add_column("Event Type", style="bold")
    table.add_column("Device", style="cyan")
    table.add_column("Severity")
    table.add_column("Actor", style="magenta")
    table.add_column("Summary")

    for e in events:
        sev_color = "red" if e.severity == "CRITICAL" else ("yellow" if e.severity == "HIGH" else "green")
        table.add_row(
            e.timestamp.strftime("%Y-%m-%d %H:%M:%S"),
            e.event_type,
            e.device_id,
            Text(e.severity, style=f"bold {sev_color}"),
            e.actor,
            e.summary,
        )

    console.print(table)


def main():
    app()


if __name__ == "__main__":
    main()
