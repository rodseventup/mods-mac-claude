// Lê Lembretes (não concluídos) e a Agenda (de agora até o fim de amanhã) pelo
// EventKit, direto no Mac, e imprime uma linha JSON. Roda empacotado em
// "Monitor Agenda.app" (o macOS só pede permissão para um app de verdade).
import EventKit
import Foundation

let loja = EKEventStore()
let grupo = DispatchGroup()
var okLembretes = false
var okAgenda = false

grupo.enter()
loja.requestFullAccessToReminders { ok, _ in okLembretes = ok; grupo.leave() }
grupo.enter()
loja.requestFullAccessToEvents { ok, _ in okAgenda = ok; grupo.leave() }
_ = grupo.wait(timeout: .now() + 60)

// ---- Modo "adicionar": cria um lembrete na lista "Pendências" (cria a lista se faltar).
// Uso: agenda --adicionar "<título>" [--notas "<texto>"] [--chave "<id único>"]
// A chave vai nas notas como [chave:…] e evita duplicar, mesmo se o lembrete já foi concluído.
let args = CommandLine.arguments
func arg(_ nome: String) -> String? {
  guard let i = args.firstIndex(of: nome), i + 1 < args.count else { return nil }
  return args[i + 1]
}
// "AAAA-MM-DD" (dia inteiro) ou "AAAA-MM-DDTHH:MM" (com hora) → componentes de data do lembrete
func componentesData(_ s0: String) -> DateComponents? {
  // Também aceita "hoje", "amanhã"/"amanha", "dd/mm" e "dd/mm/aaaa" (no fuso do Mac)
  let s1 = s0.lowercased().trimmingCharacters(in: .whitespaces)
  let calL = Calendar.current
  let hojeL = Date()
  if s1 == "hoje" || s1 == "amanhã" || s1 == "amanha" {
    let d = s1 == "hoje" ? hojeL : calL.date(byAdding: .day, value: 1, to: hojeL)!
    return calL.dateComponents([.year, .month, .day], from: d)
  }
  let barras = s1.split(separator: "/").compactMap { Int($0) }
  if barras.count == 2 || barras.count == 3 {
    var ano = barras.count == 3 ? barras[2] : calL.component(.year, from: hojeL)
    if ano < 100 { ano += 2000 }
    var c = DateComponents(calendar: calL, year: ano, month: barras[1], day: barras[0])
    // dd/mm sem ano que já passou este ano → ano que vem
    if barras.count == 2, let d = calL.date(from: c), d < calL.startOfDay(for: hojeL) { c.year = ano + 1 }
    return c
  }
  let s = s0
  let partes = s.split(separator: "T")
  let d = partes.first?.split(separator: "-").compactMap { Int($0) } ?? []
  guard d.count == 3 else { return nil }
  var c = DateComponents(calendar: Calendar.current, year: d[0], month: d[1], day: d[2])
  if partes.count > 1 {
    let h = partes[1].split(separator: ":").compactMap { Int($0) }
    if h.count >= 2 { c.hour = h[0]; c.minute = h[1] }
  }
  return c
}

// ---- Modo "definir-vence": muda a data do lembrete com essa chave (lista "Pendências").
// Uso: agenda --definir-vence "<chave>" --vence "AAAA-MM-DD"
if let chave = arg("--definir-vence"), let vence = arg("--vence").flatMap(componentesData) {
  var feitos = 0
  if okLembretes, let lista = loja.calendars(for: .reminder).first(where: { $0.title == (arg("--lista") ?? "Pendências") }) {
    let sem = DispatchSemaphore(value: 0)
    var achados: [EKReminder] = []
    loja.fetchReminders(matching: loja.predicateForIncompleteReminders(withDueDateStarting: nil, ending: nil, calendars: [lista])) { itens in
      achados = (itens ?? []).filter { ($0.notes ?? "").contains("[chave:\(chave)]") }
      sem.signal()
    }
    _ = sem.wait(timeout: .now() + 20)
    for r in achados { r.dueDateComponents = vence; if (try? loja.save(r, commit: true)) != nil { feitos += 1 } }
  }
  print("{\"ok\":\(okLembretes),\"alterados\":\(feitos)}")
  exit(0)
}

// ---- Modo "vence-id": muda a data de um lembrete pelo identificador (botão "adiantar para hoje").
// Uso: agenda --vence-id "<calendarItemIdentifier>" --vence hoje
if let id = arg("--vence-id"), let vence = arg("--vence").flatMap(componentesData) {
  var ok = false
  if okLembretes, let r = loja.calendarItem(withIdentifier: id) as? EKReminder {
    // mantém a hora, se tinha; só troca o dia
    var c = vence
    if let antes = r.dueDateComponents, antes.hour != nil, c.hour == nil { c.hour = antes.hour; c.minute = antes.minute }
    r.dueDateComponents = c
    // alarme antigo (do dia futuro) não serve mais
    if let alarmes = r.alarms { for a in alarmes where a.absoluteDate != nil { r.removeAlarm(a) } }
    ok = (try? loja.save(r, commit: true)) != nil
  }
  print("{\"ok\":\(ok)}")
  exit(0)
}

// Chaves apagadas pela pessoa: a vigia nunca recria esses itens (o e-mail segue intocado).
let arquivoIgnorados = FileManager.default.homeDirectoryForCurrentUser
  .appendingPathComponent("Library/Application Support/Monitor Mac/ignorados.txt")
func ignorados() -> Set<String> {
  let texto = (try? String(contentsOf: arquivoIgnorados, encoding: .utf8)) ?? ""
  return Set(texto.split(separator: "\n").map { String($0).trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty })
}
func ignorar(_ chave: String) {
  guard !chave.isEmpty, !ignorados().contains(chave) else { return }
  try? FileManager.default.createDirectory(at: arquivoIgnorados.deletingLastPathComponent(), withIntermediateDirectories: true)
  let linha = chave + "\n"
  if let h = try? FileHandle(forWritingTo: arquivoIgnorados) {
    h.seekToEndOfFile(); h.write(linha.data(using: .utf8)!); try? h.close()
  } else {
    try? linha.write(to: arquivoIgnorados, atomically: true, encoding: .utf8)
  }
}

if let titulo = arg("--adicionar") {
  func sair(_ v: [String: Any]) -> Never {
    let d = (try? JSONSerialization.data(withJSONObject: v)) ?? Data()
    print(String(data: d, encoding: .utf8) ?? "{}")
    exit(0)
  }
  guard okLembretes else { sair(["ok": false, "erro": "sem permissão para Lembretes"]) }
  let nomeLista = arg("--lista") ?? "Pendências"
  var lista = loja.calendars(for: .reminder).first { $0.title == nomeLista }
  if lista == nil {
    let nova = EKCalendar(for: .reminder, eventStore: loja)
    nova.title = nomeLista
    nova.source = loja.defaultCalendarForNewReminders()?.source ?? loja.sources.first { $0.sourceType == .calDAV } ?? loja.sources.first
    do { try loja.saveCalendar(nova, commit: true); lista = nova } catch { sair(["ok": false, "erro": "não criou a lista: \(error.localizedDescription)"]) }
  }
  let chave = arg("--chave")
  if let chave = chave, ignorados().contains(chave) {
    sair(["ok": true, "criado": false, "motivo": "ignorado (apagado antes pela pessoa)"])
  }
  if let chave = chave {
    let sem = DispatchSemaphore(value: 0)
    var existe = false
    loja.fetchReminders(matching: loja.predicateForReminders(in: [lista!])) { itens in
      existe = (itens ?? []).contains { ($0.notes ?? "").contains("[chave:\(chave)]") }
      sem.signal()
    }
    _ = sem.wait(timeout: .now() + 20)
    if existe { sair(["ok": true, "criado": false, "motivo": "já existe"]) }
  }
  let r = EKReminder(eventStore: loja)
  r.title = titulo
  r.calendar = lista
  var notas = arg("--notas") ?? ""
  if let chave = chave { notas += (notas.isEmpty ? "" : "\n") + "[chave:\(chave)]" }
  if !notas.isEmpty { r.notes = notas }
  if let vence = arg("--vence").flatMap(componentesData) { r.dueDateComponents = vence }
  do { try loja.save(r, commit: true) } catch { sair(["ok": false, "erro": error.localizedDescription]) }
  sair(["ok": true, "criado": true, "lista": nomeLista])
}

// ---- Modo "concluir": marca como feito o lembrete com essa chave (na lista "Pendências").
// Uso: agenda --concluir "<id único>"
if let chave = arg("--concluir") {
  let nomeLista = arg("--lista") ?? "Pendências"
  var feitos = 0
  if okLembretes, let lista = loja.calendars(for: .reminder).first(where: { $0.title == nomeLista }) {
    let sem = DispatchSemaphore(value: 0)
    var achados: [EKReminder] = []
    loja.fetchReminders(matching: loja.predicateForIncompleteReminders(withDueDateStarting: nil, ending: nil, calendars: [lista])) { itens in
      achados = (itens ?? []).filter { ($0.notes ?? "").contains("[chave:\(chave)]") }
      sem.signal()
    }
    _ = sem.wait(timeout: .now() + 20)
    for r in achados { r.isCompleted = true; if (try? loja.save(r, commit: true)) != nil { feitos += 1 } }
  }
  print("{\"ok\":\(okLembretes),\"concluidos\":\(feitos)}")
  exit(0)
}

// primeiro endereço https das notas
func linkDe(_ notas: String?) -> String? {
  guard let n = notas, let ini = n.range(of: "https://") else { return nil }
  let resto = n[ini.lowerBound...]
  let fim = resto.firstIndex(where: { $0 == " " || $0 == "\n" || $0 == "[" }) ?? resto.endIndex
  return String(resto[..<fim])
}

// chave única que a vigia grava nas notas: [chave:…]
func chaveDe(_ notas: String?) -> String? {
  guard let n = notas, let ini = n.range(of: "[chave:"), let fim = n[ini.upperBound...].firstIndex(of: "]") else { return nil }
  return String(n[ini.upperBound..<fim])
}

// ---- Modo "apagar-id": apaga o lembrete (botão 🗑 do painel).
// Uso: agenda --apagar-id "<calendarItemIdentifier>"
if let id = arg("--apagar-id") {
  var ok = false
  if okLembretes, let r = loja.calendarItem(withIdentifier: id) as? EKReminder {
    let chave = chaveDe(r.notes)
    ok = (try? loja.remove(r, commit: true)) != nil
    if ok, let chave = chave { ignorar(chave) }
  }
  print("{\"ok\":\(ok)}")
  exit(0)
}

// ---- Modo "concluir-id": marca como feito pelo identificador do lembrete (botão ✓ do painel).
// Uso: agenda --concluir-id "<calendarItemIdentifier>"
if let id = arg("--concluir-id") {
  var ok = false
  if okLembretes, let r = loja.calendarItem(withIdentifier: id) as? EKReminder {
    r.isCompleted = true
    ok = (try? loja.save(r, commit: true)) != nil
  }
  print("{\"ok\":\(ok)}")
  exit(0)
}

// ---- Modo "evento": cria evento de dia inteiro que se repete, no calendário padrão.
// Uso: agenda --evento "<título>" --inicio AAAA-MM-DD [--dia 3 --meses 1,2,...] [--alerta-h 9]
// Sem --meses: repete todo ano na data de início. Com --meses: todo ano nesses meses, no --dia.
// Não duplica: se já existir evento com o mesmo título no próximo ano, não cria.
if let titulo = arg("--evento"), let inicioC = arg("--inicio").flatMap(componentesData), let inicio = Calendar.current.date(from: inicioC) {
  func fim(_ v: [String: Any]) -> Never {
    let d = (try? JSONSerialization.data(withJSONObject: v)) ?? Data()
    print(String(data: d, encoding: .utf8) ?? "{}"); exit(0)
  }
  guard okAgenda, let cal = loja.defaultCalendarForNewEvents else { fim(["ok": false, "erro": "sem acesso à Agenda"]) }
  let agoraE = Date()
  let ate = Calendar.current.date(byAdding: .day, value: 400, to: agoraE)!
  let jaTem = loja.events(matching: loja.predicateForEvents(withStart: Calendar.current.date(byAdding: .day, value: -400, to: agoraE)!, end: ate, calendars: nil))
    .contains { $0.title == titulo }
  if jaTem { fim(["ok": true, "criado": false, "motivo": "já existe"]) }
  let ev = EKEvent(eventStore: loja)
  ev.title = titulo
  ev.calendar = cal
  ev.isAllDay = true
  ev.startDate = inicio
  ev.endDate = inicio
  let meses = (arg("--meses") ?? "").split(separator: ",").compactMap { Int($0.trimmingCharacters(in: .whitespaces)) }
  if meses.isEmpty {
    ev.addRecurrenceRule(EKRecurrenceRule(recurrenceWith: .yearly, interval: 1, end: nil))
  } else {
    let dia = Int(arg("--dia") ?? "") ?? Calendar.current.component(.day, from: inicio)
    ev.addRecurrenceRule(EKRecurrenceRule(
      recurrenceWith: .yearly, interval: 1, daysOfTheWeek: nil,
      daysOfTheMonth: [NSNumber(value: dia)], monthsOfTheYear: meses.map { NSNumber(value: $0) },
      weeksOfTheYear: nil, daysOfTheYear: nil, setPositions: nil, end: nil))
  }
  if let h = arg("--alerta-h").flatMap(Double.init) { ev.addAlarm(EKAlarm(relativeOffset: h * 3600)) }
  do { try loja.save(ev, span: .futureEvents, commit: true) } catch { fim(["ok": false, "erro": error.localizedDescription]) }
  fim(["ok": true, "criado": true, "calendario": cal.title, "fonte": cal.source.title])
}

// ---- Modo "renomear-evento": troca o título de um evento (todas as repetições).
// Uso: agenda --renomear-evento "<título atual>" --para "<título novo>"
if let antigo = arg("--renomear-evento"), let novo = arg("--para") {
  var feitos = 0
  if okAgenda {
    let c = Calendar.current
    let agoraR = Date()
    let achados = loja.events(matching: loja.predicateForEvents(
      withStart: c.date(byAdding: .day, value: -400, to: agoraR)!, end: c.date(byAdding: .day, value: 400, to: agoraR)!, calendars: nil))
      .filter { $0.title == antigo }
      .sorted { $0.startDate < $1.startDate }
    var vistos = Set<String>()
    for ev in achados where !vistos.contains(ev.eventIdentifier) {
      vistos.insert(ev.eventIdentifier)
      ev.title = novo
      if (try? loja.save(ev, span: .futureEvents, commit: true)) != nil { feitos += 1 }
    }
  }
  print("{\"ok\":\(okAgenda),\"renomeados\":\(feitos)}")
  exit(0)
}

let iso = ISO8601DateFormatter()
let fmtHora = DateFormatter(); fmtHora.dateFormat = "HH:mm"
let fmtDia = DateFormatter(); fmtDia.dateFormat = "dd/MM"
let cal = Calendar.current
let agora = Date()

// "hoje", "amanhã" ou "dd/MM", no fuso do Mac
func diaRotulo(_ d: Date) -> String {
  cal.isDateInToday(d) ? "hoje" : cal.isDateInTomorrow(d) ? "amanhã" : cal.isDateInYesterday(d) ? "ontem" : fmtDia.string(from: d)
}

func json(_ v: Any) -> String {
  let dados = try? JSONSerialization.data(withJSONObject: v, options: [])
  return dados.flatMap { String(data: $0, encoding: .utf8) } ?? "null"
}

var lembretes: [[String: Any]] = []
if okLembretes {
  let pred = loja.predicateForIncompleteReminders(withDueDateStarting: nil, ending: nil, calendars: nil)
  let sem = DispatchSemaphore(value: 0)
  loja.fetchReminders(matching: pred) { itens in
    for r in itens ?? [] {
      var item: [String: Any] = [
        "titulo": r.title ?? "",
        "lista": r.calendar?.title ?? "",
        "prioridade": r.priority,
        "atrasado": false,
        // veio da vigia de e-mails (chave gmail-… nas notas)
        "deEmail": (r.notes ?? "").contains("[chave:gmail-"),
        "id": r.calendarItemIdentifier,
        "chave": chaveDe(r.notes) ?? "",
        // primeiro link das notas (a vigia grava o link do e-mail no Gmail)
        "link": linkDe(r.notes) ?? "",
      ]
      if let comp = r.dueDateComponents, let data = cal.date(from: comp) {
        let temHora = comp.hour != nil
        item["vence"] = iso.string(from: data)
        item["quando"] = diaRotulo(data) + (temHora ? " " + fmtHora.string(from: data) : "")
        item["atrasado"] = temHora ? data < agora : cal.startOfDay(for: data) < cal.startOfDay(for: agora)
      }
      lembretes.append(item)
    }
    sem.signal()
  }
  _ = sem.wait(timeout: .now() + 20)
}

var eventos: [[String: Any]] = []
if okAgenda {
  let fim = cal.date(byAdding: .day, value: 2, to: cal.startOfDay(for: agora))!
  let pred = loja.predicateForEvents(withStart: agora, end: fim, calendars: nil)
  for ev in loja.events(matching: pred).sorted(by: { $0.startDate < $1.startDate }).prefix(30) {
    eventos.append([
      "titulo": ev.title ?? "",
      "agenda": ev.calendar?.title ?? "",
      "inicio": iso.string(from: ev.startDate),
      "quando": diaRotulo(ev.startDate) + (ev.isAllDay ? "" : " " + fmtHora.string(from: ev.startDate)),
      "diaInteiro": ev.isAllDay,
    ])
  }
}

// de onde vem cada lista (iCloud ou "No Mac": só o iCloud sincroniza com o iPhone)
let listas: [[String: Any]] = okLembretes
  ? loja.calendars(for: .reminder).map { ["titulo": $0.title, "fonte": $0.source.title, "tipo": $0.source.sourceType.rawValue] }
  : []

print(json([
  "permissao": ["lembretes": okLembretes, "agenda": okAgenda],
  "listas": listas,
  "lembretes": lembretes,
  "eventos": eventos,
]))
