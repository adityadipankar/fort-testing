# Brand logos

One SVG per brand, shown on products whose brand matches (`packages/core/src/brands.ts`).
The logos belong to their owners. They are shown only to say whose product it is, unaltered,
on a white tile (`dark: true` in `brands.ts` for a light logo that needs a black one). Take one out if its owner asks.

To add one: save the brand's own logo here as `<id>.svg` (plain drawing with a `viewBox`, no
scripts, embedded images or links, under 40 KB), add a row to `BRANDS` in `brands.ts` and a row
below. Every library and design using that brand then shows it. Tests in
`packages/core/test/brands.test.ts` check all of this.

| File | Brand | Where it came from |
| --- | --- | --- |
| abb.svg | ABB | Simple Icons 16.41.0 (from https://global.abb) |
| amd.svg | AMD | Simple Icons 16.41.0 (from https://www.amd.com) |
| apple.svg | Apple | Simple Icons 16.41.0 (from https://www.apple.com) |
| audio-technica.svg | Audio-Technica | Simple Icons 16.41.0 (from https://commons.wikimedia.org/wiki/File:Audio-technica.svg) |
| avid.svg | Avid | theSVG 4.1.8 (avid/default.svg) |
| blackmagic-design.svg | Blackmagic Design | Simple Icons 16.41.0 (from https://www.blackmagicdesign.com) |
| bluesound.svg | Bluesound | Simple Icons 16.41.0 (from https://www.bluesound.com/products/node-x) |
| bosch.svg | Bosch | Simple Icons 16.41.0 (from https://www.bosch.de) |
| bose.svg | Bose | Simple Icons 16.41.0 (from https://www.bose.com) |
| canon.svg | Canon | theSVG 4.1.8 (canon/default.svg) |
| cisco.svg | Cisco | Simple Icons 16.41.0 (from https://www.cisco.com) |
| dell.svg | Dell | Simple Icons 16.41.0 (from https://www.dell.com) |
| denon.svg | Denon | Simple Icons 16.41.0 (from https://www.denon.com) |
| elgato.svg | Elgato | Simple Icons 16.41.0 (from https://www.elgato.com/en/media-room) |
| epson.svg | Epson | Simple Icons 16.41.0 (from https://global.epson.com/IR/library/) |
| focusrite.svg | Focusrite | theSVG 4.1.8 (focusrite-badge/default.svg) |
| fortinet.svg | Fortinet | Simple Icons 16.41.0 (from https://www.fortinet.com) |
| google.svg | Google | Simple Icons 16.41.0 (from https://partnermarketinghub.withgoogle.com) |
| gopro.svg | GoPro | theSVG 4.1.8 (gopro/default.svg) |
| hitachi.svg | Hitachi | Simple Icons 16.41.0 (from https://commons.wikimedia.org/wiki/File:Hitachi_inspire_the_next-Logo.svg) |
| hp.svg | HP | Simple Icons 16.41.0 (from https://brandcentral.hp.com/us/en/elements/hp-logo.html) |
| hpe.svg | HPE | theSVG 4.1.8 (hewlett-packard-enterprise-badge/default.svg) |
| huawei.svg | Huawei | Simple Icons 16.41.0 (from https://e.huawei.com/ph/material/partner/0a72728b864949c48b22106454352483) |
| ibm.svg | IBM | theSVG 4.1.8 (ibm/default.svg) |
| intel.svg | Intel | Simple Icons 16.41.0 (from https://www.intel.com/content/www/us/en/newsroom/resources/press-kits-intel-overview.html) |
| jbl.svg | JBL | Simple Icons 16.41.0 (from https://www.jbl.com) |
| juniper.svg | Juniper Networks | theSVG 4.1.8 (juniper-networks/default.svg) |
| legrand.svg | Legrand | Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Logo_Legrand_SA.svg |
| lenovo.svg | Lenovo | Simple Icons 16.41.0 (from https://news.lenovo.com/press-kits/) |
| lg.svg | LG | Simple Icons 16.41.0 (from https://www.lg.com/global/our-brand/brand-expression/elements/logo/index.jsp) |
| logitech.svg | Logitech | theSVG 4.1.8 (logitech-badge/default.svg) |
| microsoft.svg | Microsoft | theSVG 4.1.8 (microsoft/default.svg) |
| mikrotik.svg | MikroTik | Simple Icons 16.41.0 (from https://mikrotik.com/aboutus) |
| nec.svg | NEC | Simple Icons 16.41.0 (from https://commons.wikimedia.org/wiki/File:NEC_logo.svg) |
| netgear.svg | NETGEAR | Simple Icons 16.41.0 (from https://www.powershift.netgear.de/images/powershift/collateral/logos-visio-icons/brandguideline_partner_2018.pdf) |
| nvidia.svg | NVIDIA | Simple Icons 16.41.0 (from https://www.nvidia.com/en-us) |
| panasonic.svg | Panasonic | Simple Icons 16.41.0 (from https://www.panasonic.com) |
| philips.svg | Philips | theSVG 4.1.8 (philips/default.svg) |
| philips-hue.svg | Philips Hue | Simple Icons 16.41.0 (from https://www.philips-hue.com/en-us/support/faq) |
| poly.svg | Poly | Simple Icons 16.41.0 (from https://www.poly.com) |
| qnap.svg | QNAP | Simple Icons 16.41.0 (from https://marketing.qnap.com/resource/qnap-logo-k100) |
| raspberry-pi.svg | Raspberry Pi | Simple Icons 16.41.0 (from https://www.raspberrypi.org/trademark-rules) |
| roku.svg | Roku | Simple Icons 16.41.0 (from https://www.roku.com) |
| samsung.svg | Samsung | Simple Icons 16.41.0 (from https://www.samsung.com/us/about-us/brand-identity/logo/) |
| schneider-electric.svg | Schneider Electric | Simple Icons 16.41.0 (from https://www.se.com/us/en/assets/739/media/202250/SE_logo-LIO-white_header.svg) |
| seagate.svg | Seagate | Simple Icons 16.41.0 (from https://branding.seagate.com/productpage/3fc51aba-c35a-4eff-a833-a258b0440bd2) |
| sennheiser.svg | Sennheiser | Simple Icons 16.41.0 (from https://sennheiser.com) |
| shure.svg | Shure | Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Shure_Logo_2024.svg |
| siemens.svg | Siemens | Simple Icons 16.41.0 (from https://siemens.com) |
| sonos.svg | Sonos | Simple Icons 16.41.0 (from https://www.sonos.com/en-gb/home) |
| sony.svg | Sony | Simple Icons 16.41.0 (from https://www.sony.com) |
| steinberg.svg | Steinberg | Simple Icons 16.41.0 (from https://new.steinberg.net/press/) |
| synology.svg | Synology | Simple Icons 16.41.0 (from https://www.synology.com/en-global/company/branding) |
| toshiba.svg | Toshiba | Simple Icons 16.41.0 (from https://commons.wikimedia.org/wiki/File:Toshiba_logo.svg) |
| tp-link.svg | TP-Link | Simple Icons 16.41.0 (from https://www.tp-link.com) |
| ubiquiti.svg | Ubiquiti | Simple Icons 16.41.0 (from https://www.ui.com) |
| viewsonic.svg | ViewSonic | theSVG 4.1.8 (viewsonic/default.svg) |
| wacom.svg | Wacom | Simple Icons 16.41.0 (from https://support.wacom.com/hc/en-us) |
| western-digital.svg | Western Digital | theSVG 4.1.8 (western-digital/default.svg) |
| yamaha.svg | Yamaha | theSVG 4.1.8 (yamaha-corporation/default.svg) |
| zoom.svg | Zoom | Simple Icons 16.41.0 (from https://brand.zoom.us/media-library/) |
