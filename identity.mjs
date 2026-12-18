import * as locales from "@faker-js/faker";

const aliases = {
  at_AT: "de_AT",
  zh_C: "zh_CN",
  sr_Cyrl_RS: "sr_RS_latin",
  sr_Latn_RS: "sr_RS_latin",
  me_ME: "sr_RS_latin",
};
const dialing = Object.fromEntries(
  "AR:54 AM:374 AU:61 AT:43 BD:880 BE:32 BR:55 BG:359 CA:1 C:86 HR:385 CY:357 CZ:420 DK:45 EG:20 EE:372 FI:358 FR:33 GE:995 DE:49 GR:30 HK:852 HU:36 IS:354 IN:91 ID:62 IR:98 IL:972 IT:39 JP:81 JO:962 KZ:7 LV:371 LT:370 MY:60 MD:373 MN:976 ME:382 NP:977 NL:31 NZ:64 NG:234 NO:47 PE:51 PH:63 PL:48 PT:351 RO:40 RU:7 SA:966 RS:381 SG:65 SK:421 SI:386 ZA:27 KR:82 ES:34 SE:46 CH:41 TW:886 TH:66 TR:90 UG:256 UA:380 GB:44 US:1 VE:58 VN:84"
    .split(" ")
    .map((pair) => pair.split(":")),
);
function dataset(id) {
  const key = aliases[id] || id;
  return (
    locales["faker" + key.toUpperCase()] ||
    locales["faker" + key.toUpperCase().split("_")[0]] ||
    locales.fakerEN
  );
}
const escape = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const fail = (message, statusCode = 400) =>
  Object.assign(new Error(message), { statusCode });

export function identityFormAction(html, pathname) {
  return html.replace(
    /<form action="[^"]*\/fake-name-generator" method="post">/i,
    () => '<form action="' + escape(pathname) + '" method="post">',
  );
}

export function identityDownloads(html) {
  const match = html.match(/var e = (\{"first_name":[^\n]*?\});/);
  if (!match) return html;
  const serialized = JSON.stringify(JSON.parse(match[1])).replaceAll('<','\\u003c');
  return html.replace('</body>', () => `<script type="application/json" id="mockchat-identity-data">${serialized}</script>
  <script>
  document.addEventListener('click', async function(event) {
    const b = event.target.closest('button');
    if (!b || !b.matches('#downloadJson,#downloadCsv,#snapshot,button[onclick*="downloadJson"],button[onclick*="downloadCsv"],button[onclick*="snapshot"]')) return;
    event.preventDefault();event.stopImmediatePropagation();
    const action = b.id || b.getAttribute('onclick');
    if (action.includes('snapshot')) {
      await PixelDOM.download(document.querySelector('#temp_download'),'mockchat-identity.png',{type:'png'});
      return;
    }
    const data = JSON.parse(document.getElementById('mockchat-identity-data').textContent);
    const csv = action.includes('Csv');
    const cell = v => '"' + String(v ?? '').replaceAll('"','""') + '"';
    const text = csv ? [Object.keys(data),Object.values(data)].map(row=>row.map(cell).join(',')).join('\\r\\n') : JSON.stringify(data,null,2);
    const url=URL.createObjectURL(new Blob([text],{type:csv?'text/csv;charset=utf-8':'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='mockchat-identity.'+(csv?'csv':'json');a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  },true);
  </script></body>`);
}
function record(fields) {
  const f = dataset(fields.get("locale")),
    names = dataset(fields.get("nameset")),
    g = locales.fakerEN;
  const pick = (arr) => g.helpers.arrayElement(arr);
  const integer = (min, max) => g.number.int({ min, max });
  const digits = (n) =>
    g.string.numeric({ length: n, allowLeadingZeros: true });
  const sex = fields.get("gender") || pick(["male", "female"]);
  const first = names.person.firstName(sex),
    last = names.person.lastName(sex);
  const age = integer(
    Number(fields.get("ageLower")),
    Number(fields.get("ageUpper")),
  );
  const today = new Date(),
    born = new Date(
      Date.UTC(today.getUTCFullYear() - age, integer(0, 11), integer(1, 28)),
    );
  if (
    born.getUTCMonth() > today.getUTCMonth() ||
    (born.getUTCMonth() === today.getUTCMonth() &&
      born.getUTCDate() > today.getUTCDate())
  )
    born.setUTCFullYear(born.getUTCFullYear() - 1);
  const m = born.getUTCMonth(),
    zodiac = [
      "Capricorn",
      "Aquarius",
      "Pisces",
      "Aries",
      "Taurus",
      "Gemini",
      "Cancer",
      "Leo",
      "Virgo",
      "Libra",
      "Scorpio",
      "Sagittarius",
    ];
  const height = integer(145, 198),
    inches = Math.round(height / 2.54),
    weight = integer(45, 104),
    lbs = Math.round(weight * 2.20462);
  const company = f.company.name(),
    salary = integer(24000, 145000),
    code = dialing[fields.get("locale").split("_").at(-1)];
  const amount = (v) => String(v);
  return {
    first_name: first,
    middle_name: names.person.firstName(sex),
    last_name: last,
    gender: sex,
    address: f.location.streetAddress(),
    city: f.location.city(),
    state: fields.get("locale") === "ro_MD" ? "" : f.location.state(),
    zip: fields.get("locale") === "en_HK" ? "" : f.location.zipCode(),
    phone: f.phone.number(),
    phone_code: Number(code),
    ssn: digits(3) + "-" + digits(2) + "-" + digits(2) + "XX",
    lat: g.location.latitude(),
    lng: g.location.longitude(),
    birthday: born.toLocaleDateString("en-US", {
      month: "long",
      day: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    }),
    age,
    hair_color: pick(["black", "brown", "blonde", "red"]),
    eye_color: pick(["brown", "blue", "green", "hazel"]),
    ethnicity: "Unspecified",
    email: g.internet.exampleEmail(),
    username: g.internet.username(),
    password: g.internet.password(),
    website: g.internet.domainWord() + ".example",
    user_agent: g.internet.userAgent(),
    uuid: g.string.uuid(),
    ip: g.internet.ipv4(),
    local_ip: "192.168." + integer(0, 255) + "." + integer(1, 254),
    ipv6: g.internet.ipv6(),
    mac_address: g.internet.mac(),
    emoji: g.internet.emoji(),
    card: g.finance.creditCardNumber(),
    expiry:
      String(integer(1, 12)).padStart(2, "0") +
      "/" +
      String(today.getUTCFullYear() + integer(1, 4)).slice(-2),
    cvc: digits(3),
    card_type: "Sample card",
    bank_name: company + " Bank",
    account_number: digits(12),
    routing: digits(9),
    iban: g.finance.iban(),
    bitcoin: g.finance.bitcoinAddress(),
    ethereum: g.finance.ethereumAddress(),
    ripple: "r" + g.string.alphanumeric(32),
    monero: "4" + g.string.alphanumeric(94),
    company,
    job_title: f.person.jobTitle(),
    company_tagline: f.company.catchPhrase(),
    company_description: f.company.buzzPhrase(),
    company_ein: digits(2) + "-" + digits(7),
    salary_per_year: amount(salary),
    salary_per_hour: amount(Math.round((salary / 2080) * 100) / 100),
    company_email: g.internet.exampleEmail(),
    education_level: pick(["Certificate", "Bachelor", "Master"]),
    university: f.location.city() + " University",
    height_cm: height,
    height:
      Math.floor(inches / 12) + "' " + (inches % 12) + '" (' + height + " cm)",
    weight_kg: weight,
    weight_lbs: lbs,
    weight: lbs + " lbs (" + weight + " kg)",
    blood_type: pick(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]),
    ups_tracking_number: "1Z" + g.string.alphanumeric(16).toUpperCase(),
    western_union_mtcn: digits(10),
    money_gram_mtcn: digits(8),
    favorite_color: fields.get("favcolor"),
    vehicle: g.vehicle.vehicle(),
    guid: g.string.uuid(),
    zodiac:
      zodiac[
        (m +
          (born.getUTCDate() >=
          [20, 19, 21, 20, 21, 21, 23, 23, 23, 23, 22, 22][m]
            ? 1
            : 0)) %
          12
      ],
  };
}

export async function renderIdentity(req, html) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 4096) throw fail("Form too large", 413);
    chunks.push(Buffer.from(chunk));
  }
  const fields = new URLSearchParams(Buffer.concat(chunks).toString());
  for (const name of ["nameset", "locale", "gender"]) {
    const select =
      html.match(
        new RegExp(
          '<select[^>]*name="' + name + '"[^>]*>([\\s\\S]*?)</select>',
        ),
      )?.[1] || "";
    if (
      !Array.from(
        select.matchAll(/<option[^>]*value="([^"]*)"/g),
        (m) => m[1],
      ).includes(fields.get(name))
    )
      throw fail("Invalid " + name);
  }
  const low = Number(fields.get("ageLower")),
    high = Number(fields.get("ageUpper"));
  if (
    !Number.isInteger(low) ||
    !Number.isInteger(high) ||
    low < 1 ||
    high > 100 ||
    low > high ||
    !/^#[a-f0-9]{6}$/i.test(fields.get("favcolor"))
  )
    throw fail("Invalid age or color");
  const d = record(fields);
  const fullname = ["first", "middle", "last"]
    .map(
      (part, i) =>
        '<span class="span_' +
        part +
        "_name" +
        (i < 2 ? " mr-1" : "") +
        '">' +
        escape(d[part + "_name"]) +
        "</span>",
    )
    .join("");
  const rows = [
    fullname,
    fullname,
    ...[
      d.birthday,
      d.gender,
      d.age + " years old",
      d.phone_code,
      d.zodiac,
      d.height,
      d.weight,
      d.blood_type,
      d.favorite_color,
      d.hair_color,
      d.eye_color,
      d.ethnicity,
      d.vehicle,
      d.ssn,
      d.phone,
      d.email,
      [d.address, d.city, d.state, d.zip].join(" "),
      d.username,
      d.password,
      d.website,
      d.user_agent,
      d.uuid,
      d.ip,
      d.local_ip,
      d.ipv6,
      d.mac_address,
      d.ups_tracking_number,
      d.western_union_mtcn,
      d.money_gram_mtcn,
      d.company,
      d.job_title,
      d.company_tagline,
      d.company_description,
      d.company_ein,
      d.salary_per_year,
      d.salary_per_hour,
      d.company_email,
      d.education_level,
      d.university,
      d.card,
      d.expiry,
      d.cvc,
      d.card_type,
      d.bank_name,
      d.account_number,
      d.routing,
      d.iban,
      d.lat + ", " + d.lng,
      d.guid,
      d.emoji,
      d.bitcoin,
      d.ethereum,
      d.ripple,
      d.monero,
    ].map(escape),
  ];
  let i = 0;
  html = html.replace(
    /(<p class="user-detail">)[\s\S]*?(<\/p>)/g,
    (_, a, b) => a + rows[i++] + b,
  );
  if (i !== rows.length) throw Error("Identity template layout changed");
  html = html.replace(
    /var e = \{"first_name":[^\n]*?\};/g,
    () => "var e = " + JSON.stringify(d).replaceAll("<", "\\u003c") + ";",
  );
  html = html.replace(
    /(<select[^>]*name="(nameset|locale|gender)"[^>]*>)([\s\S]*?)(<\/select>)/g,
    (_, a, name, opts, b) =>
      a +
      opts.replace(/<option\b[^>]*>/g, (tag) => {
        const clean = tag.replace(/\s+selected(?:="[^"]*")?/gi, "");
        return clean.match(/value="([^"]*)"/)?.[1] === fields.get(name)
          ? clean.replace(">", " selected>")
          : clean;
      }) +
      b,
  );
  return html
    .replace(/(<span class="ageRangeCount">)[^<]*/, (_, start) => start + low + " - " + high)
    .replace("JSON.stringify(jsonData[header])", `'"' + String(jsonData[header]).replaceAll('"', '""') + '"'`)
    .replace(
      /<input[^>]*name="(ageLower|ageUpper|favcolor|colorCode)"[^>]*>/g,
      (tag, name) =>
        tag.replace(
          /value="[^"]*"/,
          'value="' +
            (name === "colorCode" ? fields.get("favcolor") : fields.get(name)) +
            '"',
        ),
    )
    .replace(
      /changecolor\('#[\da-f]{6}'\)/gi,
      () => "changecolor('" + fields.get("favcolor") + "')",
    );
}
