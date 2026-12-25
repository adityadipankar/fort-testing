import { type BrandLibrary, POWER, RS232, port, ports } from "./define";

const QLAN_A = port("LAN A (Q-LAN, Dante)", "dante", "bidirectional");
const QLAN_B = port("LAN B (redundant)", "ethernet", "bidirectional");

function spaQf(outputs: number, price: number) {
  return {
    model: `SPA-Qf 60x${outputs}`, name: `${outputs}-channel networked amplifier, 60 W`, category: "speaker" as const, price,
    ports: [
      ...ports(outputs, "Amp OUT", "speaker", "out"), ...ports(2, "Flex", "analog_audio", "bidirectional"),
      port("GPIO", "control", "bidirectional"), port("LAN (Q-LAN)", "dante", "bidirectional"), POWER,
    ],
    source: "https://www.qsys.com/resource-files/productresources/amp/spa-q/q_amp_spa-qf_usermanual.pdf",
  };
}

export const QSC: BrandLibrary = {
  brand: "QSC",
  code: "QSYS",
  checked: "2026-12-18",
  entries: [
    { model: "Core Nano", name: "Q-SYS audio, video and control processor (network I/O)", category: "dsp", price: 3000, rackUnits: 1,
      ports: [QLAN_A, QLAN_B, ...ports(2, "RS-232", "rs232", "bidirectional"), port("USB-C", "usb", "bidirectional"),
        port("USB-B", "usb", "bidirectional"), ...ports(4, "USB-A", "usb", "out"), POWER],
      source: "https://help.qsys.com/content/Hardware/Processing/Core_Nano.htm" },
    { model: "Core 110f", name: "Q-SYS processor with analog I/O", category: "dsp", price: 6000, rackUnits: 1, powerW: 120,
      ports: [
        ...ports(8, "Mic/Line IN", "analog_audio", "in"), ...ports(8, "Line OUT", "analog_audio", "out"),
        ...ports(8, "Flex", "analog_audio", "bidirectional"), QLAN_A, QLAN_B,
        port("USB-B", "usb", "bidirectional"), ...ports(4, "USB-A", "usb", "out"), port("POTS RJ-11", "other", "bidirectional"), POWER,
      ],
      source: "https://www.qsys.com/resource-files/productresources/dn/dsp_cores/core_110f/q_dn_core_110f_specs.pdf" },
    { model: "NV-32-H (Core Capable)", name: "Q-SYS network video endpoint, 3 in / 2 out HDMI", category: "switcher", price: 3000, rackUnits: 1, powerW: 57,
      ports: [
        ...ports(3, "HDMI IN", "hdmi", "in"), ...ports(2, "HDMI OUT", "hdmi", "out"),
        port("LAN A (PoE++)", "poe", "bidirectional"), QLAN_B, port("USB-A", "usb", "out"), port("USB-B", "usb", "bidirectional"),
        port("Audio IN 3.5 mm", "analog_audio", "in"), port("Audio OUT 3.5 mm", "analog_audio", "out"),
        port("GPIO", "control", "bidirectional"), RS232, port("Power 48 V DC", "power", "in"),
      ],
      source: "https://www.qsys.com/resource-files/productresources/dn/nv-32-h_series/q_dn_nv32h_corecapable_specs.pdf" },
    { model: "I/O-8 Flex", name: "Q-SYS 8-channel flex audio I/O expander", category: "dsp", price: 1500, powerW: 28.8,
      ports: [
        ...ports(8, "Flex", "analog_audio", "bidirectional"), port("GPIO IN", "control", "in"), port("GPIO OUT", "control", "out"),
        RS232, ...ports(2, "USB-A", "usb", "out"), port("USB-B", "usb", "bidirectional"),
        port("LAN A (PoE+)", "poe", "in"), QLAN_B, port("Power 24 V DC", "power", "in"),
      ],
      source: "https://www.qsys.com/resource-files/productresources/dn/io_peripherals/io-8_flex/q_sys_io_8flex_usermanual.pdf" },
    { model: "PTZ-IP 12x72", name: "PTZ camera 12x, IP/HDMI/SDI", category: "camera", price: 3000, powerW: 12,
      ports: [port("LAN (PoE)", "poe", "bidirectional"), port("HDMI OUT", "hdmi", "out"), port("3G-SDI OUT", "sdi", "out"), port("Power 12 V DC", "power", "in")],
      source: "https://www.qsys.com/resource-files/productresources/dn/av_to_usb_bridging/ptz-ip_cameras/q_dn_qsys_ptz_ip_12x72camera_archengspecs.txt" },
    ...([[50, 1500], [70, 2000], [101, 2800]] as const).map(([inch, price]) => ({
      model: `TSC-${inch}-G3`, name: `Q-SYS ${(inch / 10).toFixed(inch % 10 ? 1 : 0)}" touch screen controller, PoE`, category: "control" as const, price,
      ports: [port("LAN (PoE)", "poe" as const, "in" as const)],
      source: "https://www.qsys.com/resource-files/productresources/dn/touchscreen_controller_peripherals/q_dn_qsys_tsc-g3_specs.pdf",
    })),
    spaQf(2, 1200),
    spaQf(4, 1600),
    { model: "AD-C6T-ZB", name: '6.5" ceiling loudspeaker, 70/100 V', category: "speaker", price: 250,
      ports: [port("SPK IN", "speaker", "in"), port("SPK THRU", "speaker", "out")],
      source: "https://www.qsys.com/resource-files/productresources/spk/ad/ad-c6t-zb/q_spk_ad_c6t_zb_spec_sheet.pdf" },
    { model: "NL-C4", name: '4" network ceiling loudspeaker, Q-LAN, PoE', category: "speaker", price: 900, powerW: 24,
      ports: [port("LAN (PoE+, Q-LAN)", "dante", "bidirectional")],
      source: "https://www.qsys.com/resource-files/productresources/dn/nl_series/q_dn_qsys_nl-c4_specs.pdf" },
    { model: "NV-21-HU", name: "Q-SYS network video endpoint, HDMI and USB-C", category: "switcher", price: 2000, powerW: 40,
      ports: [
        port("HDMI IN", "hdmi", "in"), port("HDMI OUT", "hdmi", "out"), port("USB-C (DP Alt)", "usb", "bidirectional"),
        port("USB-A", "usb", "out"), port("LAN (PoE++)", "poe", "bidirectional"), RS232, port("Power 12 V DC", "power", "in"),
      ],
      source: "https://help.qsys.com/content/Hardware/Video/NV-21-HU.htm" },
  ],
};
