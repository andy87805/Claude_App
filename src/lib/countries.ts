/** 每個國家一個時區（有好幾個時區的取最多人去的），整理自 IANA 的 zone.tab。前兩個字是國家代碼 */
const TABLE = `
ADEurope/Andorra AEAsia/Dubai AFAsia/Kabul AGAmerica/Antigua AIAmerica/Anguilla ALEurope/Tirane AMAsia/Yerevan AOAfrica/Luanda
ARAmerica/Argentina/Buenos_Aires ASPacific/Pago_Pago ATEurope/Vienna AUAustralia/Sydney AWAmerica/Aruba AXEurope/Mariehamn AZAsia/Baku
BAEurope/Sarajevo BBAmerica/Barbados BDAsia/Dhaka BEEurope/Brussels BFAfrica/Ouagadougou BGEurope/Sofia BHAsia/Bahrain BIAfrica/Bujumbura
BJAfrica/Porto-Novo BLAmerica/St_Barthelemy BMAtlantic/Bermuda BNAsia/Brunei BOAmerica/La_Paz BQAmerica/Kralendijk BRAmerica/Sao_Paulo BSAmerica/Nassau
BTAsia/Thimphu BWAfrica/Gaborone BYEurope/Minsk BZAmerica/Belize CAAmerica/Toronto CCIndian/Cocos CDAfrica/Kinshasa CFAfrica/Bangui
CGAfrica/Brazzaville CHEurope/Zurich CIAfrica/Abidjan CKPacific/Rarotonga CLAmerica/Santiago CMAfrica/Douala CNAsia/Shanghai COAmerica/Bogota
CRAmerica/Costa_Rica CUAmerica/Havana CVAtlantic/Cape_Verde CWAmerica/Curacao CXIndian/Christmas CYAsia/Nicosia CZEurope/Prague DEEurope/Berlin
DJAfrica/Djibouti DKEurope/Copenhagen DMAmerica/Dominica DOAmerica/Santo_Domingo DZAfrica/Algiers ECAmerica/Guayaquil EEEurope/Tallinn EGAfrica/Cairo
EHAfrica/El_Aaiun ERAfrica/Asmara ESEurope/Madrid ETAfrica/Addis_Ababa FIEurope/Helsinki FJPacific/Fiji FKAtlantic/Stanley FMPacific/Pohnpei
FOAtlantic/Faroe FREurope/Paris GAAfrica/Libreville GBEurope/London GDAmerica/Grenada GEAsia/Tbilisi GFAmerica/Cayenne GGEurope/Guernsey GHAfrica/Accra
GIEurope/Gibraltar GLAmerica/Nuuk GMAfrica/Banjul GNAfrica/Conakry GPAmerica/Guadeloupe GQAfrica/Malabo GREurope/Athens GSAtlantic/South_Georgia
GTAmerica/Guatemala GUPacific/Guam GWAfrica/Bissau GYAmerica/Guyana HKAsia/Hong_Kong HNAmerica/Tegucigalpa HREurope/Zagreb HTAmerica/Port-au-Prince
HUEurope/Budapest IDAsia/Jakarta IEEurope/Dublin ILAsia/Jerusalem IMEurope/Isle_of_Man INAsia/Kolkata IOIndian/Chagos IQAsia/Baghdad IRAsia/Tehran
ISAtlantic/Reykjavik ITEurope/Rome JEEurope/Jersey JMAmerica/Jamaica JOAsia/Amman JPAsia/Tokyo KEAfrica/Nairobi KGAsia/Bishkek KHAsia/Phnom_Penh
KIPacific/Tarawa KMIndian/Comoro KNAmerica/St_Kitts KPAsia/Pyongyang KRAsia/Seoul KWAsia/Kuwait KYAmerica/Cayman KZAsia/Almaty LAAsia/Vientiane
LBAsia/Beirut LCAmerica/St_Lucia LIEurope/Vaduz LKAsia/Colombo LRAfrica/Monrovia LSAfrica/Maseru LTEurope/Vilnius LUEurope/Luxembourg LVEurope/Riga
LYAfrica/Tripoli MAAfrica/Casablanca MCEurope/Monaco MDEurope/Chisinau MEEurope/Podgorica MFAmerica/Marigot MGIndian/Antananarivo MHPacific/Majuro
MKEurope/Skopje MLAfrica/Bamako MMAsia/Yangon MNAsia/Ulaanbaatar MOAsia/Macau MPPacific/Saipan MQAmerica/Martinique MRAfrica/Nouakchott
MSAmerica/Montserrat MTEurope/Malta MUIndian/Mauritius MVIndian/Maldives MWAfrica/Blantyre MXAmerica/Mexico_City MYAsia/Kuala_Lumpur MZAfrica/Maputo
NAAfrica/Windhoek NCPacific/Noumea NEAfrica/Niamey NFPacific/Norfolk NGAfrica/Lagos NIAmerica/Managua NLEurope/Amsterdam NOEurope/Oslo NPAsia/Kathmandu
NRPacific/Nauru NUPacific/Niue NZPacific/Auckland OMAsia/Muscat PAAmerica/Panama PEAmerica/Lima PFPacific/Tahiti PGPacific/Port_Moresby PHAsia/Manila
PKAsia/Karachi PLEurope/Warsaw PMAmerica/Miquelon PNPacific/Pitcairn PRAmerica/Puerto_Rico PSAsia/Hebron PTEurope/Lisbon PWPacific/Palau
PYAmerica/Asuncion QAAsia/Qatar REIndian/Reunion ROEurope/Bucharest RSEurope/Belgrade RUEurope/Moscow RWAfrica/Kigali SAAsia/Riyadh
SBPacific/Guadalcanal SCIndian/Mahe SDAfrica/Khartoum SEEurope/Stockholm SGAsia/Singapore SHAtlantic/St_Helena SIEurope/Ljubljana SJArctic/Longyearbyen
SKEurope/Bratislava SLAfrica/Freetown SMEurope/San_Marino SNAfrica/Dakar SOAfrica/Mogadishu SRAmerica/Paramaribo SSAfrica/Juba STAfrica/Sao_Tome
SVAmerica/El_Salvador SXAmerica/Lower_Princes SYAsia/Damascus SZAfrica/Mbabane TCAmerica/Grand_Turk TDAfrica/Ndjamena TFIndian/Kerguelen TGAfrica/Lome
THAsia/Bangkok TJAsia/Dushanbe TKPacific/Fakaofo TLAsia/Dili TMAsia/Ashgabat TNAfrica/Tunis TOPacific/Tongatapu TREurope/Istanbul
TTAmerica/Port_of_Spain TVPacific/Funafuti TWAsia/Taipei TZAfrica/Dar_es_Salaam UAEurope/Kyiv UGAfrica/Kampala USAmerica/New_York UYAmerica/Montevideo
UZAsia/Tashkent VAEurope/Vatican VCAmerica/St_Vincent VEAmerica/Caracas VGAmerica/Tortola VIAmerica/St_Thomas VNAsia/Ho_Chi_Minh VUPacific/Efate
WFPacific/Wallis WSPacific/Apia YEAsia/Aden YTIndian/Mayotte ZAAfrica/Johannesburg ZMAfrica/Lusaka ZWAfrica/Harare
`

export const COUNTRY_ZONES: [code: string, tz: string][] = TABLE.trim().split(/\s+/).map((row) => [row.slice(0, 2), row.slice(2)])

/** 有好幾個時區的國家：只寫國家不夠，寫城市才準 */
export const WIDE = ['US', 'CA', 'AU', 'BR', 'RU', 'MX', 'ID']

const SHORT: Record<string, string> = { HK: '香港', MO: '澳門' }
const names = new Intl.DisplayNames(['zh-TW'], { type: 'region' })
export const countryName = (code: string): string => SHORT[code] ?? names.of(code) ?? code
