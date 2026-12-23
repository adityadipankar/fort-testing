import AVFoundation
import ExpoModulesCore
import RoomPlan
import UIKit

/// Room scanning with Apple RoomPlan, for Rigg Survey.
///
/// `scan()` shows RoomPlan's own capture screen full screen. The surveyor walks
/// the room, taps Done, looks at the 3D result and taps "Use scan". The promise
/// then resolves with a small JSON summary of the room (walls, doors, windows,
/// openings, floors, furniture: sizes in metres and 4x4 transforms column by
/// column), which @signal/core's addScannedRoom turns into sketch areas.
/// Cancel resolves null. Nothing leaves the phone here.
public class RiggRoomScanModule: Module {
  private var controller: RoomScanViewController?

  public func definition() -> ModuleDefinition {
    Name("RiggRoomScan")

    /// True on devices RoomPlan runs on: iPhone Pro / iPad Pro models with LiDAR.
    Function("isSupported") { () -> Bool in
      RoomCaptureSession.isSupported
    }

    AsyncFunction("scan") { (options: ScanOptions, promise: Promise) in
      guard RoomCaptureSession.isSupported else {
        promise.reject("ERR_ROOM_SCAN_UNSUPPORTED", "Room scanning needs an iPhone or iPad with LiDAR.")
        return
      }
      // Without the camera RoomPlan only shows a black screen, so ask before opening it.
      AVCaptureDevice.requestAccess(for: .video) { allowed in
        DispatchQueue.main.async {
          guard allowed else {
            promise.reject("ERR_ROOM_SCAN_NO_CAMERA", "Rigg Survey can't use the camera. Allow it in Settings > Apps > Rigg Survey, then scan again.")
            return
          }
          self.open(options, promise)
        }
      }
    }
    .runOnQueue(DispatchQueue.main)
  }

  private func open(_ options: ScanOptions, _ promise: Promise) {
    guard controller == nil else {
      promise.reject("ERR_ROOM_SCAN_BUSY", "A room scan is already open.")
      return
    }
    guard let presenter = appContext?.utilities?.currentViewController() else {
      promise.reject("ERR_ROOM_SCAN_NO_VIEW", "Couldn't open the scanner.")
      return
    }
    let vc = RoomScanViewController(tint: UIColor(hex: options.tint)) { [weak self] room in
      self?.controller = nil
      // null when cancelled, else the room as JSON.
      let value: Any? = room.map(RoomScanJSON.encode)
      promise.resolve(value)
    }
    vc.modalPresentationStyle = .fullScreen
    controller = vc
    presenter.present(vc, animated: true)
    // iOS refuses without an error, for example when something else is opening.
    if vc.presentingViewController == nil {
      controller = nil
      promise.reject("ERR_ROOM_SCAN_NO_VIEW", "Couldn't open the scanner. Try again.")
    }
  }
}

struct ScanOptions: Record {
  /// The app's brand colour for the main button, e.g. "#0a7f58".
  @Field var tint: String?
}

extension UIColor {
  convenience init?(hex: String?) {
    guard var s = hex?.trimmingCharacters(in: .whitespaces) else { return nil }
    if s.hasPrefix("#") { s.removeFirst() }
    guard s.count == 6, let v = UInt32(s, radix: 16) else { return nil }
    self.init(
      red: CGFloat((v >> 16) & 0xff) / 255,
      green: CGFloat((v >> 8) & 0xff) / 255,
      blue: CGFloat(v & 0xff) / 255,
      alpha: 1
    )
  }
}

/// RoomPlan's capture screen with Cancel and Done / Use scan buttons.
final class RoomScanViewController: UIViewController, RoomCaptureViewDelegate {
  private var captureView: RoomCaptureView!
  private let tint: UIColor?
  private var onFinish: ((CapturedRoom?) -> Void)?
  private var room: CapturedRoom?
  private var scanning = false
  private let doneButton = UIButton(type: .system)
  private let cancelButton = UIButton(type: .system)

  init(tint: UIColor?, onFinish: @escaping (CapturedRoom?) -> Void) {
    self.tint = tint
    self.onFinish = onFinish
    super.init(nibName: nil, bundle: nil)
  }

  required init?(coder: NSCoder) {
    fatalError("RoomScanViewController is made in code")
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    captureView = RoomCaptureView(frame: view.bounds)
    captureView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    captureView.delegate = self
    view.addSubview(captureView)

    style(cancelButton, title: "Cancel", filled: false)
    cancelButton.addTarget(self, action: #selector(cancelTapped), for: .touchUpInside)
    style(doneButton, title: "Done", filled: true)
    doneButton.addTarget(self, action: #selector(doneTapped), for: .touchUpInside)
    for b in [cancelButton, doneButton] {
      b.translatesAutoresizingMaskIntoConstraints = false
      view.addSubview(b)
    }
    let guide = view.safeAreaLayoutGuide
    NSLayoutConstraint.activate([
      cancelButton.leadingAnchor.constraint(equalTo: guide.leadingAnchor, constant: 16),
      cancelButton.topAnchor.constraint(equalTo: guide.topAnchor, constant: 8),
      doneButton.trailingAnchor.constraint(equalTo: guide.trailingAnchor, constant: -16),
      doneButton.topAnchor.constraint(equalTo: guide.topAnchor, constant: 8),
    ])
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    guard !scanning, room == nil else { return }
    scanning = true
    UIApplication.shared.isIdleTimerDisabled = true
    captureView.captureSession.run(configuration: RoomCaptureSession.Configuration())
  }

  override func viewWillDisappear(_ animated: Bool) {
    super.viewWillDisappear(animated)
    UIApplication.shared.isIdleTimerDisabled = false
  }

  /// Closed by something other than its own buttons: stop, and count it as cancelled, so the next scan can open.
  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    guard isBeingDismissed || presentingViewController == nil, let onFinish else { return }
    self.onFinish = nil
    if scanning { captureView.captureSession.stop() }
    scanning = false
    onFinish(nil)
  }

  private func style(_ b: UIButton, title: String, filled: Bool) {
    var c: UIButton.Configuration = filled ? .filled() : .tinted()
    c.title = title
    c.cornerStyle = .capsule
    c.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 18, bottom: 10, trailing: 18)
    if filled {
      if let tint { c.baseBackgroundColor = tint }
      c.baseForegroundColor = .white
    } else {
      c.baseBackgroundColor = UIColor.black.withAlphaComponent(0.5)
      c.baseForegroundColor = .white
    }
    b.configuration = c
  }

  @objc private func cancelTapped() {
    if scanning { captureView.captureSession.stop() }
    scanning = false
    finish(nil)
  }

  @objc private func doneTapped() {
    if let room {
      finish(room)
      return
    }
    guard scanning else { return }
    // Stop scanning: RoomPlan works out the room and shows it; then "Use scan".
    scanning = false
    captureView.captureSession.stop()
    doneButton.isEnabled = false
    doneButton.configuration?.title = "Working…"
  }

  private func finish(_ room: CapturedRoom?) {
    guard let onFinish else { return }
    self.onFinish = nil
    dismiss(animated: true) { onFinish(room) }
  }

  // MARK: RoomCaptureViewDelegate

  func captureView(shouldPresent roomDataForProcessing: CapturedRoomData, error: Error?) -> Bool {
    true
  }

  func captureView(didPresent processedResult: CapturedRoom, error: Error?) {
    room = processedResult
    doneButton.isEnabled = true
    doneButton.configuration?.title = "Use scan"
  }
}

/// The room as plain JSON for JavaScript (see RoomScan in @signal/core/src/roomScan.ts).
enum RoomScanJSON {
  static func encode(_ room: CapturedRoom) -> [String: Any] {
    var out: [String: Any] = [
      "version": 1,
      "walls": room.walls.map { surface($0, "wall") },
      "doors": room.doors.map { surface($0, "door") },
      "windows": room.windows.map { surface($0, "window") },
      "openings": room.openings.map { surface($0, "opening") },
      "objects": room.objects.map { object($0) },
    ]
    if #available(iOS 17.0, *) {
      out["floors"] = room.floors.map { surface($0, "floor") }
    }
    return out
  }

  private static func surface(_ s: CapturedRoom.Surface, _ category: String) -> [String: Any] {
    var d: [String: Any] = [
      "category": category,
      "dimensions": vector(s.dimensions),
      "transform": matrix(s.transform),
    ]
    if #available(iOS 17.0, *), !s.polygonCorners.isEmpty {
      d["corners"] = s.polygonCorners.map(vector)
    }
    return d
  }

  private static func object(_ o: CapturedRoom.Object) -> [String: Any] {
    [
      "category": String(describing: o.category),
      "dimensions": vector(o.dimensions),
      "transform": matrix(o.transform),
    ]
  }

  private static func vector(_ v: simd_float3) -> [Double] {
    [Double(v.x), Double(v.y), Double(v.z)]
  }

  private static func matrix(_ m: simd_float4x4) -> [Double] {
    [m.columns.0, m.columns.1, m.columns.2, m.columns.3].flatMap { [Double($0.x), Double($0.y), Double($0.z), Double($0.w)] }
  }
}
