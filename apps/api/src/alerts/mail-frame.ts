/**
 * Puts the Samp360 DIY logo above the text of a mail to staff. The picture comes from the web address of this
 * Samp360 DIY; a mail program that blocks pictures shows the name beside it, so nothing is lost.
 */
export const mailFrame = (baseUrl: string, html: string) =>
  '<div style="font:15px/1.6 system-ui,sans-serif;max-width:600px">' +
  '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr>' +
  `<td><img src="${baseUrl.replace(/\/+$/, '').replace(/"/g, '%22')}/icons/192.png" width="40" height="40" alt="" style="display:block;border:0"></td>` +
  '<td style="padding-left:10px;font:800 20px system-ui,sans-serif;color:#0a0f33">Samp<span style="color:#5b45f0">360</span> DIY</td>' +
  `</tr></table>${html}</div>`;
