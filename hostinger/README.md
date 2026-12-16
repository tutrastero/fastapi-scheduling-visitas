# Scheduling Visitas — versión Node.js (Hostinger)

Port a Node.js del bot FastAPI (`main.py`, `handlers/`, `services/`) para ejecutarlo en Hostinger, que no
puede correr Python/uvicorn. Misma API, mismas llamadas a Acuity, Bitrix24, Airtable y Telegram, mismos
mensajes de log y mismo panel `/monitor`. **El código que se despliega es el de esta carpeta**; el Python
queda como referencia y respaldo.

| Qué | Dónde |
|---|---|
| Webhook de Acuity | `POST /acuity` (form o JSON; firma `X-Acuity-Signature` si hay `ACUITY_WEBHOOK_SECRET`) |
| Estado / contadores | `GET /`, `GET /api/stats` |
| Panel | `GET /monitor` (login compartido con Monitor Global: `/login`, `/logout`, `/sso`) |
| Flujos | `lib/handlers/creada.js`, `modificada.js` (espera 60 s), `cancelada.js` |

## Configuración

Variables de entorno en `.env` (junto a `server.js`, nunca en git):

`ACUITY_USER_ID`, `ACUITY_API_KEY`, `ACUITY_WEBHOOK_SECRET` (opcional), `BITRIX_URL` (webhook entrante),
`AIRTABLE_TOKEN`, `AIRTABLE_BASE_ID`, `AIRTABLE_TABLE_ID`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`,
`SSO_SHARED_SECRET` (el de Monitor Global), `USERS_FILE` (por defecto `data/users.json`, con los hashes bcrypt
de Monitor Global).

El estado vive en `data/` (fuera de git): `monitor_state.json` (resúmenes e historial del panel),
`bot.log` y `users.json`. El logo del login es `assets/logo.png` (no se versiona).

## Despliegue

En Hostinger la app corre con Passenger: `~/domains/<dominio>/nodejs/` con `public_html/.htaccess`
(`PassengerAppType node`, `PassengerStartupFile server.js`, Node 22). Para actualizar, desde esta carpeta:

```bash
tar --exclude=node_modules --exclude=data --exclude=.env --exclude=test -czf - . | ssh -p 65002 <usuario>@<host> \
  'cd ~/domains/<dominio>/nodejs && tar xzf - && PATH=/opt/alt/alt-nodejs22/root/usr/bin:$PATH npm ci --omit=dev && touch tmp/restart.txt'
```

## Diferencias con la versión FastAPI

- Sin `/deploy` (git pull + reinicio): no aplica en Hostinger.
- Sin el monitor de IP del servidor (llevaba meses fallando con `Permission denied`).
- Sin los avisos de Telegram «servicio iniciado/detenido»: Passenger arranca y para el proceso a menudo.
  Se mantienen los avisos de error.
- Los errores HTTP ocultan el token del webhook de Bitrix24 (el original lo escribía en el log y en Telegram).
- El monitor escapa el email, el id y el resto de campos que vienen del webhook; el id de la cita se codifica
  en la URL de Acuity y las comillas se escapan en la fórmula de Airtable.
- Las fechas se interpretan como `datetime.fromisoformat` de Python 3.10 (el de producción): sin «Z» ni `+HH`.

Igual que el original: `ACUITY_WEBHOOK_SECRET` vacío significa que `/acuity` acepta cualquier petición.
Conviene activar la firma en Acuity y fijar el secreto.

## Pruebas

`npm test` arranca el bot Python original y este port contra un servidor simulado de Acuity, Bitrix24,
Airtable y Telegram, les manda los mismos eventos y compara respuestas, peticiones salientes, estado del
panel y HTML. Necesita Python con `fastapi`, `httpx`, `bcrypt`, `python-multipart` y `uvicorn`, y usa los
puertos locales 8191-8193. Todos los datos de `test/` son sintéticos.
