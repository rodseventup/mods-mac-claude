// Lê as temperaturas do Mac (Apple Silicon) sem senha, pelos sensores HID do
// sistema, e o estado térmico do macOS. Imprime uma linha JSON:
// {"cpu":<máx tdie °C>,"media":<média tdie>,"bateria":<°C ou null>,"estado":"nominal|fair|serious|critical"}
import Foundation
import IOKit

typealias Client = OpaquePointer
@_silgen_name("IOHIDEventSystemClientCreate") func hidCreate(_ a: CFAllocator?) -> Client?
@_silgen_name("IOHIDEventSystemClientSetMatching") func hidSetMatching(_ c: Client, _ m: CFDictionary) -> Int32
@_silgen_name("IOHIDEventSystemClientCopyServices") func hidServices(_ c: Client) -> Unmanaged<CFArray>?
@_silgen_name("IOHIDServiceClientCopyProperty") func hidProp(_ s: OpaquePointer, _ k: CFString) -> Unmanaged<CFTypeRef>?
@_silgen_name("IOHIDServiceClientCopyEvent") func hidEvent(_ s: OpaquePointer, _ t: Int64, _ o: Int32, _ ts: Int64) -> OpaquePointer?
@_silgen_name("IOHIDEventGetFloatValue") func hidFloat(_ e: OpaquePointer, _ f: Int32) -> Double

let tipoTemperatura: Int64 = 15
var cpu: [Double] = []
var bateria: Double? = nil

if let c = hidCreate(kCFAllocatorDefault) {
  _ = hidSetMatching(c, ["PrimaryUsagePage": 0xff00, "PrimaryUsage": 5] as CFDictionary)
  if let lista = hidServices(c)?.takeRetainedValue() as? [AnyObject] {
    for item in lista {
      let s = OpaquePointer(Unmanaged.passUnretained(item).toOpaque())
      let nome = (hidProp(s, "Product" as CFString)?.takeRetainedValue() as? String) ?? ""
      guard let ev = hidEvent(s, tipoTemperatura, 0, 0) else { continue }
      let v = hidFloat(ev, Int32(tipoTemperatura << 16))
      if v <= 0 || v > 130 { continue }
      let n = nome.lowercased()
      if n.contains("tdie") { cpu.append(v) }
      else if n.contains("battery") && bateria == nil { bateria = v }
    }
  }
}

let estados = ["nominal", "fair", "serious", "critical"]
let estado = estados[min(estados.count - 1, ProcessInfo.processInfo.thermalState.rawValue)]
func num(_ v: Double?) -> String { v.map { String(format: "%.1f", $0) } ?? "null" }
let maximo = cpu.max()
let media = cpu.isEmpty ? nil : cpu.reduce(0, +) / Double(cpu.count)
// Contadores de tempo do processador (desde que o Mac ligou): o mod guarda a leitura anterior
// e calcula a % de uso pela diferença — mesmo método do Monitor de Atividade.
var carga = host_cpu_load_info()
var tam = mach_msg_type_number_t(MemoryLayout<host_cpu_load_info>.stride / MemoryLayout<integer_t>.stride)
let okTicks = withUnsafeMutablePointer(to: &carga) {
  $0.withMemoryRebound(to: integer_t.self, capacity: Int(tam)) { host_statistics(mach_host_self(), HOST_CPU_LOAD_INFO, $0, &tam) }
} == KERN_SUCCESS
let t = carga.cpu_ticks
let ticks = okTicks ? "[\(t.0),\(t.1),\(t.2),\(t.3)]" : "null" // user, system, idle, nice
print("{\"cpu\":\(num(maximo)),\"media\":\(num(media)),\"bateria\":\(num(bateria)),\"estado\":\"\(estado)\",\"sensores\":\(cpu.count),\"ticks\":\(ticks)}")
