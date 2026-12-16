import io

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

from app.schemas import AdminTimesheetResponse
from app.time_utils import OVERTIME_MODE_LABELS, format_duration_hhmm, to_sao_paulo


def _style_header(ws, row_idx: int) -> None:
    fill = PatternFill(start_color="0F766E", end_color="0F766E", fill_type="solid")
    font = Font(color="FFFFFF", bold=True)
    for cell in ws[row_idx]:
        cell.fill = fill
        cell.font = font
        cell.alignment = Alignment(horizontal="center", vertical="center")


def _auto_fit_columns(ws) -> None:
    for col in ws.columns:
        max_len = 0
        col_letter = col[0].column_letter
        for cell in col:
            val = "" if cell.value is None else str(cell.value)
            max_len = max(max_len, len(val))
        ws.column_dimensions[col_letter].width = min(max_len + 4, 36)


def build_admin_timesheet_workbook(timesheet: AdminTimesheetResponse) -> bytes:
    """Create a formatted multi-sheet Excel (.xlsx) workbook for Admin accounting."""
    wb = Workbook()

    # Sheet 1: Resumo por Funcionario
    ws_summary = wb.active
    ws_summary.title = "Resumo por Funcionario"
    ws_summary.append(
        [
            "Funcionário",
            "E-mail",
            "Carga Diária",
            "Intervalo Padrão (min)",
            "Regime",
            "Dias Trabalhados",
            "Total Trabalhado",
            "Total em Pausa",
            "Horas Extras",
            "Saldo Banco de Horas",
        ]
    )
    _style_header(ws_summary, 1)

    total_worked = 0
    total_pause = 0
    total_overtime = 0
    total_bank = 0

    for item in timesheet.users:
        total_worked += item.total_worked_seconds
        total_pause += item.total_pause_seconds
        total_overtime += item.total_overtime_seconds
        total_bank += item.bank_balance_seconds
        ws_summary.append(
            [
                item.user_name,
                item.user_email,
                format_duration_hhmm(item.daily_workload_minutes * 60),
                item.default_lunch_minutes,
                OVERTIME_MODE_LABELS.get(item.overtime_mode, item.overtime_mode),
                item.days_worked,
                format_duration_hhmm(item.total_worked_seconds),
                format_duration_hhmm(item.total_pause_seconds),
                format_duration_hhmm(item.total_overtime_seconds),
                format_duration_hhmm(item.bank_balance_seconds, signed=True),
            ]
        )

    ws_summary.append(
        [
            "TOTAL GERAL",
            "",
            "",
            "",
            "",
            sum(u.days_worked for u in timesheet.users),
            format_duration_hhmm(total_worked),
            format_duration_hhmm(total_pause),
            format_duration_hhmm(total_overtime),
            format_duration_hhmm(total_bank, signed=True),
        ]
    )
    for cell in ws_summary[ws_summary.max_row]:
        cell.font = Font(bold=True)
    _auto_fit_columns(ws_summary)

    # Sheet 2: Espelho Diario
    ws_daily = wb.create_sheet("Espelho Diario")
    ws_daily.append(
        [
            "Data",
            "Funcionário",
            "Local",
            "Entrada",
            "Pausa",
            "Volta",
            "Saída",
            "Intervalo Definido (min)",
            "Pausa Real",
            "Trabalhado",
            "Carga Esperada",
            "Horas Extras",
            "Saldo Banco de Horas",
            "Regime",
            "Selfies Verificadas",
            "Fora do Horário",
            "Justificativa",
            "Revisão Admin",
        ]
    )
    _style_header(ws_daily, 1)

    def fmt_time(dt) -> str:
        if dt is None:
            return "—"
        return to_sao_paulo(dt).strftime("%H:%M:%S")

    for row in timesheet.daily_rows:
        if row.rejected_reviews > 0:
            review_label = "Rejeitado"
        elif row.pending_reviews > 0:
            review_label = "Pendente"
        else:
            review_label = "Aprovado"
        ws_daily.append(
            [
                row.work_date.strftime("%d/%m/%Y"),
                row.user_name,
                row.workplace_name,
                fmt_time(row.entrada_at),
                fmt_time(row.pausa_at),
                fmt_time(row.volta_at),
                fmt_time(row.saida_at),
                row.planned_break_minutes,
                format_duration_hhmm(row.pause_seconds),
                format_duration_hhmm(row.worked_seconds),
                format_duration_hhmm(row.expected_seconds),
                format_duration_hhmm(row.overtime_seconds),
                format_duration_hhmm(row.bank_delta_seconds, signed=True),
                OVERTIME_MODE_LABELS.get(row.overtime_mode, row.overtime_mode),
                "Sim" if row.all_selfies_verified else "Não",
                "Sim" if row.has_late_entry else "Não",
                row.justifications or "—",
                review_label,
            ]
        )

    _auto_fit_columns(ws_daily)

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()

