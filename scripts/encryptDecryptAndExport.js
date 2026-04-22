/* eslint-disable no-console */
require("dotenv").config();

const fs = require("fs/promises");
const path = require("path");
const { encryptObject, decryptObject } = require("../utils/crypto");

const mode = "decrypt"; // "encrypt" or "decrypt"
const obj = [
    {
        "firstName": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.jk05xh-B67llluGLlo5irVNQku_DgQWBpVvd0kvQdWvrAfGBJtPo_rF0OD5YuwThXQ6YcSoX2L5e2c2xEU_pIFiIRw5y5tQpa5XrlyAWVtt0C4u04jgajOgkesFFaI4G_4QWQv5jSFHP0X72joNzIEJxR2IuSmfTO6wZJGvVB03LF1zG1dQ7FtsMHIDyQL1Yrcy_GebVrSuf6k06eFsXXmzjr4GGUWVCELCcjxPsxfkAKq2IvY-4o3L-r8PS2-WV1uIZh8EziPS87e-i2Zni4iW3PDghFR1aYsRw6lh6AtRUXliKVg9m6X0LinhERRuwDfcCIKBZe8v_app0wmpWzQ.vyOGhG7MBYcjNJO8.qBxgb21oRqU.zY_7p7XU98FHyS09qFhWNw",
        "lastName": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.b_RS_ItRM72VMUNt121bUGhMcE-46InEgGD_OiuTzgla1xVkQkK7pwUSZgKdxYfYPNLP3dWS1MM0u9TsCsoF4dXyfX-rj0D0N0MnL9aLFf2k0ZsgiDkSuBN32K8vuI0JS8KtA4QjIuT6OmOP_Y-wB2WjL0sXIlh2ahLtumtsEKtXclSNZCP5CuM3BAZXfNvQuS54upMLebrYNsgLXwcj7XmxasMZId9xw83Q3O69FXlYXSn2dOx4ojMPz_6QMCcpEpR8pQNl-Kvi55P2ciFUezDEaU5S0ADW8HJLRgE59TqRIULA8rl70IIaAp6aYW0zdJIL0o3-Gv9X7O9la7wufQ.ezo6q_DKEtwhwz89.ISN1VKeW.fZAuy4SGp1dUjw7y2umLDA",
        "name": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.d-7_kzxqBZnCOcYMmD4NBui-M2zClF3dy_0Ma5am9kA-V_QwHI33A-XHtZMa6_h98a5hk2X19L-Hx_wLWp6K5ABW3NvD8Om28vMQ1zSlxu7J7yiDw9jUuHdM2JUgqcwA4PBeKAQHEn3MsxUP9B9p-8tALx0FnItWMVg4PjrE6TBBC1_D8emxdXSyq0CHGnb-hn-EDgwoMUSizQP84dDK4097Q06lj8jw24aS73VygoTpSZ1Vne_Xc6ANaDDWhgWTC1vHHJAqK1Cw5R8pm-XPFRV8d68tSlgTMLapMXcFx8FJoCwN3F952CSGCTfs4y9lCF5ycZiS2N7HTApeFIw4aQ.i23NzNg5oOpHFbcL.gcm0_ULKTAaa8PojlE_0.N6KdS5pNtehspS2WbrCBjA",
        "isActive": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.bqeDLJJR76b4k2YV8QezxKy4Ojl5ZFHDCWmpUs9V2HWoB5sjhBssn74PTD8TbjSY6-tgnaaJJGN8Xr4no8OyuFhGDWK5WK2js5XWNDSXwoj3Fo4Ddb-YuVpi6aRGwxPLJX5U8XEY4smebrq8zbpTaBTnGqXa4GivWgxC_8ZSQzi9Nep7YWwXkUQgF7fzJXxHwGVf_ysdKUc0JhhOqUkzBonuN6D2SPGL_MW1ghIIVVOX_jo5UvktIOszZKB8bKU2tl7_40OBW4xH19O4ioVj0zFYDFHKL-Irk-RqglzL2NqZhoBtyJCHc5uIYAvkC4PZkLNEeKE2DmM0KgQZ0g7yFw.RXfiy3AzmDWtQFsc.9_RWpw.XfIHTsyMGOUPcM47-ae5Ww",
        "roleName": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.PqHvkxpkHxz_m9oDFz23Np4fl2l8v9E9ayJnnirXekKR44gBbKaikVB_o8rPytHjsmI9IXYgTVpiF4dlxhxQBU634CWK1xnr6Oa8Tni2q8kTaRcHSE1DptoeFHho7Gd2JS3FSWBLoN1xrsnS7zObma6rnAUhx5iiNIcys82d3HRny3mUbcMNZ8WKo7KL5MMQcrLWopts9wVn8LDU6x0PZV1xcTIy05ZWyA-i6tuhURhDZWZLqVwpfSMhwDDt2FJ37zPED64Bud7Iwdrqrlsu6iN1B_jPz8qHfIFgbEHizCelY_DBHCzC-8IcR38oE3RLhZ7OwHuD3qvyS6SMcPLajg.i_XvsfaQdur9L8yL.mp1z6BId-XOEii4i.XYSjoP9_DuxZ4YTsxci-1Q",
        "email": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.Vz-5Uz6ITucclSB5uY-NoRzau10MNIesqSea-QSpO5RNjo6wnt9oyUEJX8fz8kR1qSFI8vgsCfkdReZFa3uDZL2yDp0fTQohXEzU6jbRPRNZCWE-tCzqNItpRsUQCuZjgOjxIKUsRvERzH4Tn7OB5XmdItyovBrOLE67T92GjuywDo_xY99_Px77oc6NxwpzNiPjky8bj2aJR9iowiUmnwgfmm6AIl5Uph_M3fI8wwYDpwpYERI1bqjnEbOXQdUy4ivNcKVhOTS83VGfCm7nAPe8Of4CtbeEu7nIqhoAuZqhLVpx25nfH82mYikRjlzchnbR3073_UMoxygAO7efJQ.sbAg_v5HDh3B257_.fG1hwg6GxDpSZoqc7Cm8gOXLvYE.2pS0h6Kl-R2vD_vnF-kW0Q",
        "state": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.SaQyAvZf6p7QBerDR473R2hgmMIBTgIVV9Xhlt00qWJx7DcmYMBpcDRUy6ZQ7SRRCySjyb9n-FGj54Y5-jUCFm3YFrD5mm4OZD-mfAkSjeGn5ApX1hX3So_6xaa0YeZsMWA0eDLAw9yWSwzuQhgxES27GySNlRJwycZ1SKQQGH8u3g29brkBt7nvl_p6G1TfVKAz_w3Fx5dUsI0plNXNi9GiAdcrjGAA3ynIJIFvpaWVwQlG2XsyzZo_x3GOdvIx5yVnoICIjRdfUUHlx2c2Mat1CccWcNXOL8DdTewGSZsao1nXd2wao8VZ-m3QBuduvT_TE3m68TlUECdSl1BJUg.IgBW9p4lYKxISck5.gLIwt5NN2dunbiyvInPh2w.2f4aHSDy7b9YQkHxbsfmiw",
        "district": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.dY2hHtQ94s80lwuzpS7CRezUYzi2OQoiTJsPVpNwHZjQn8Y0QomFAiExbzFj1-IKW05glTJ2KS3f1SiGuL4-68iE2jajgF8yM1e-40ZoHKx7_H9UTojJgEz-EnqytlTkW-AL1YYvJThbxs0g7EwVnlhkb-U47fv2hfnfejXtl1V2PCSNyzV6GZXX9RtODjMjvxjnk1WTeCmwzofvPhSafn2qOTolm6zcbD8d60XGd2hmhbgIdyP9hK0nUh4rcvpixoPAJS_sJ0BNdCtlndaGMrrQrIKPHGKllEfWYRItHErtn3TPjgtI1xSCZa0jxg-pKKo0fe10m4ruGYREYVdVHA.34jTrF8xcgqHtfoq.0Enwbo0BKA.R0BdhkzW2rRbB06qFI3Lgg",
        "block": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.fhdL1REGay7nykuErzolENVU9NZgUUyNqb458EuMsQlDv792ArDWye8P5LLr5SVtAPV1YkQNLafxQKDWf8YrN62b7MawcGhzSuESi_aTbMgAtg64RFoFW05GolQT8g9a3kAVvlINmC0VXRB8BVFD-OfkUzr_OagHVFulb5Ws5KqkO19BWNhbS8jT5ClwrfreMOrixs38RHNePhzRPqBOb0ZYZAyvFIxwA76_IlkfMnQpZCPm7L2_30kXThwOs2x13NBFJsNi2EyE40lNGIrSjzDqcoBVUCgFPxmwmEJTmSBejTejNU97MXK8xaMFlsX7w0RnweliLn0Ka0sS2QcSew.bU6ItkVzjAEgU06P.1gTsHxAUnjJDlR3f.5kDxyrrh43FRDQ8jyXqiOw",
        "createdAt": {},
        "updatedAt": {},
        "Id": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.BpkjBxhQPUyqwJUcRjWSUcuXzkzgb6uygaqk7rnkPCCTItGIA_EZHNn1N35Nh470OgVnWZ9QHbe9Gjtxj24H0mzyYujixgpw0XeXWP4G79S7NgSGjg0M-ljCEa-NFJetyJg6uPfuDwTLZnNLaqluTXPzg3ejyJuX1G3Ib_eOSu2X77slP-6sqC4EPc84et1hWHge8QwvOLs_AFk6HxGWJgGaZ_j9vpMixyfFTaO8X3Q2Z8Gms7WhmILxVpMZukvs6toSdEfhuwJkOb5O74JNBPAi_ZEJaODqcDwpM3Aen2VTgNxpzIF58PjbPVcMEpFgNLd8m56uNDG5ZnAfN4LAIg.OgQGY_Q-8bg8fD8B.AmeAkOf5N_W4lvaYoAc_.km5RmhF07k5beAkYYJabXA"
    },
    {
        "firstName": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.VRfnfhe98M_B3epvqbAHTcuIlbfvMaMbvNKGhtUYb_wqnvOnHEZGrj0AEn-TBgN-oIINz0KDIICu6kk-WDOSMGVC6n8-OJtHp0NyL8292dLD6G7fqwDyj_Voer11qG73A3sQR7JcmhV0lZmcnnvVM5mRS_vsSHjcpba-QUERSgIYrTdGuFwJMIanM35OwJsJnclTM6n3OefKzaO39Ymwk2Y9RMu5835p0f5fqdnhLeZhgqFvY_d6Anc2nxjHdjnNt8gtHp4wXCUuPkrONS4NcW3b9_rilN0YMZJe0P_R9odM12pSKq3mPZuwbnSCdIwXu_YTYygY0fEnuA3YRZmCkA.1X6dCBavwsqU9wQU.hUfbUjU.IKsQyPmYVnn-0dZo3jwStA",
        "lastName": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.MNKATDRCRv19osPcN-2Uo091aGC5uDvP-DDhHZpdtOrTsuAabfqHLUSPiS2K4xnG23jmDwx1NaKnr9VhcK50ZJvLLHcuuLIp6TnKlgdcjgeuHoua0DiEvUtHm7JNXtDsg3bm8h0n6KzQf5BaHN5z3fh53hpdQrzue8WfOyauSxjrqadyxYG4fJNTEp0pOviIgIBjD6VP5o0lkCUOwhK4ttmz1Lk7T8-WKyrUXFK3OU3h4xNVfU8U47cJ-5J4On1oLi74QAWOeGc7CCNB2tjDe2dqUo9RbZekMEqSPzjprEJCzfXTQUZfc-Ew5wHVOewJ2BSR2KkE7CdqaCqxdzICrA.WKfYoLq3sxi46nZc.jk_pIvQ.lxPdZyYJFpjz57GfAyW0OQ",
        "name": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.TD7vRIT7pA3K9MsG2aJzTcmUoF4pqpiwuX2nJZm2Cnj7jCtxJ4yKKGv2ExkIPl01ukUPpg_zawvCA_H-aqwEJKOnqaxQtd3JAeIznJPaFGIe9zXdSOQzUYP-AjJSpN4W42IC6r_LioVkgZyXYtY6YiTw3d_OHw3LQNwsJi_k8TGJ1L8C4_pfohc3RB4O1Nhks-KYeRDbY2e7J8eUYGpnpdjNgFoc3YxT_PC50KVxvHe3ezMXb7HWEGAtcIfzA6XtlauhQx0Q29sd1-RvHHN5gYruiSu4QLBKeIXhHL4jWCyEtdmAWRWPAJsgyQ5SBjfwRY-Zz7eJU8fZ7R9wFvAKrg.66Edr0VNmAhtPSer.3ACB6jrm_TaF0pQ.J4NB3PHFuDZ2WvS3Aucwpw",
        "isActive": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.eVvox4HaqHyfm_va4aKz3o3UUqBmb6BrmBNkhY84QGa5GTjKrb_i1P71Vy_uNR5iTZbYLubF6_vb5bOxAccBWrMNP6LKzYapE1NYM9jygXcAAtZbKoC5xFLHd8Kzz8h7Dpy_y5P_i3zQasZ1rMQmu-mZ4k_bePaNxYeYz8yrUM0wyB31Hsiju8UFRHyoprTKFDjeGotOM8lBb6Lr3TmbeCBqzL11eTHNFxI8Bw7mFlhHzkWPTRXxmJW7z-NIgQCOHG9EPVzQC5Q11qr7xTdF9GHWt2WUYnWiGMq0a4W-NdkE93_8RI8Efi8m3CNxx5-us8O2XcntSIfGv4Uq6H3QOg.15GhteqF2FB4qxWv.xQkyfw.kffeFJklSIwFrtmYwwjFAQ",
        "roleName": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.GTpRMkfjkfcIQg62tf6JsCySp3lwvGAeHURVjoudlO3Yyt70zC6gI45dzMWfeAIp7WInArX4EoIa9WTnKHsJv-b4VXfv2pK0Amm3D15FoNQSc86xVrCt6xs4EOOCbrNhAe_gQeipFF3ykmmZG12mTD6bG3-AiUUWFUOArz8sIhKAtM7qclxDp6Qye_GmCvrmD9Yn8LUqBd5qHqyh53dVc161TyqIB-uKEYUZoZPQgNPfmLDpV737TrOhtaorm9a-uHwjmoNmp_FiLAAIc0S2a1UcL3N84PVnUefTTwtb5g237jzUWhgu6T_P700zuU3NIUde9Bgy8KRPlTsMzSakbw.DIifie9ggdhVcacz.CXMsLEM.63SesS8KuF4nF7C2vHA2tg",
        "email": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.ZTtDvfDtlXpE7S_PXuqPWqhZ51JGz6yYOmb9JXgWg_nCLVCOHxXiL9lxsZhMMOw_VzFxs23yDxF7KQ3iHltP8Ma5__9pMt_uEOEZVeUT6iiZAF3fz2eXi-2ou41lIK-cJMA5uH7KLNE5nKbxccGzZlCgAFejBe0vHw5_JqaUR_ykAiuLzMFMhIseHVw96vNeQSWl_TYLbI4bF0SaNjKIxienUbfWIjoIhpI1qfC3bQ6-yLRE_eJi-CfTJBAHO1aqBS7qAL_3aZpu1ZJs9DVxyF_3a5GzXA4gVUOyz3ff9cs2Glw_Pg4E_HApSrYeSUKiAr3vKl1wlzuWUYMgjgsuvg.nVg4FfdyouYRJSR1.iD7vlM554ZC5zLK8x0yU.d5o5RRHbN_pGdohgfRJt7Q",
        "state": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.JLMGki69gy3doAQswSbE_hbDitayDO6XbIHC9bWfbEcSDgnMipGFvlM3U5QIE7MmJkcVT70BZIGWpJOCOICskvimwK74_wxmNzTnH0c5ffoxx5SlRBX0tSs6ByeawIqQvGL34xo4I09KeqFP68Vy6rqFgFHzCZWLN7DuSek7ZJpRDdFZvfko8j100Na_YhtLKXrR3yBPeSLrRfOVUGoaO4j2dvjjEmAnFaZ3o5xybU4GQmXUdpeeEzFfLDKXJ31tP0xtGgjJ9Tt4G5x6pW9dU4nod7HYvGTCsYDQcG5qrol5tu2WuQpB2VDQDy5zBmyD2vwGxIozyjlwu3sVpCtWIw.LFgKGlxFzOH7mmSP.2efX5B23k4EZ_JADnUkNgw.JVbvW6hT7IM8HUtN0y6GWQ",
        "district": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.QqJdsOiQoPbf-TwXAdPChPoIq632Q0mcVJV8BBOBJVP_TmdvlQuFqFjPHYz27u4drO-L9S-f-nA3AwrXlYS0CjumTSGtJ6mk1mzGNpkzCJxN_SPVQPqLp2GQsU_dAfGE52QkA1VkCKCAAADncmFKqppqtkvtbxc9UWT_vRRZ5E4ktaRTGmcaRTrukaBD7h0ZW7PrZF7XMHZZYWx1hzFLHtAQUzhBcMsh925UmHzx1bYlT8ykAmT5craqAT0ql5Tefdjm0zYUgndEVOgDNDhUopcaDK2drCV_zxwsYjagDdA9xyfJMGWTXXQL4t7us4nM-KWQqZCgBHH9I3DCPZtNwg.QfpSKF9_Ruyg9qWM.1c18E7sBoA.LhX_MNqDMn4doWiOyyp9MQ",
        "block": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.W0PlCvvtu_umytF6H_beE-Ja4jmu-ycr_mNFN9fU6NghHPb3R6SDW1P5DZJGRnJAJgTHY9ZYE7fn3bBjXUDJEz4161U641xJ2dP0XhjxDKiz54VFleFYMROZ80qKhiFp0XbwASdtpCJEdDDyDQ5-yG_DKYIiwGaa_q9c6LVnCTl1wsn0rUKTM4IxJ9hK-R03ROxlgWrLLLeGEX0UOa2K5Vkv8-ET3VxaUb_x0N9ArsduHaBZWH2suW50BgaUddkqodVcDy1vCMGQ1jqIj2zx5w-dqimMw98eHcxK0cdVfR55JfUQASqmKy1YayDnC2li6LgttZhJxiBtLjpNauiY-g.mjnj9Lbb2VfGOmeJ.OfdYLN_4do1Orv3t.VZ8qUkbOJAqyLTWgFPkz7Q",
        "createdAt": {},
        "updatedAt": {},
        "Id": "eyJhbGciOiJSU0EtT0FFUC0yNTYiLCJlbmMiOiJBMjU2R0NNIn0.TF9TCW4j3YgXqTi1ONFGoq1RxExtgltloXUilQxa_dclCtE3Q4FX7g4hsscYQzkJP-I2IpvD1HChjmK1m1GC2dEO-6FWbPBbpkbgs9PKr62av7G8W6Fqn9hxnvXdQXMiNAOk3Txwsn3rxIHXxSTkH06C-OlZMl6vL_kyZVmTy_UsY0zSql3iwQMWScpCx4hjFMk1j4SeFnLd3oBG_DkYDFYi_W2W4vCUZZWqDbOmb4UgCDHPGUKn69FUujp63lQXWML67WsDVyZJNZwen8iKzR18WBiO5fiCuXwo0cPTtoDHIp18J-Uxp6-uKIYHBBe94chDgZXPehVDrMFgTwbkTQ.m--mUnS36zjuqCv7.DFOG4u7O_7ZN3JGkHtSU.RtYRFA2vwGMpvwGKZB8Y4Q"
    }
];

const OUTPUT_FILE_PATH = path.join(__dirname, "result.json");

const validateInput = (value) => {
  if (!value || typeof value !== "object") {
    throw new Error("obj must be an object or array");
  }
};

const getKeyByMode = (selectedMode) => {
  if (selectedMode === "encrypt") {
    const key = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
    if (!key) {
      throw new Error(
        "Missing LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY in environment"
      );
    }
    return key;
  }

  if (selectedMode === "decrypt") {
    const key = process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;
    if (!key) {
      throw new Error(
        "Missing LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY in environment"
      );
    }
    return key;
  }

  throw new Error('Invalid mode. Use "encrypt" or "decrypt".');
};

const run = async () => {
  validateInput(obj);
  const key = getKeyByMode(mode);

  const result =
    mode === "encrypt"
      ? await encryptObject(obj, key)
      : await decryptObject(obj, key);

  await fs.writeFile(OUTPUT_FILE_PATH, JSON.stringify(result, null, 2), "utf8");
  console.log(`Result exported to ${OUTPUT_FILE_PATH}`);
};

run().catch((error) => {
  console.error("encryptDecryptAndExport failed:", error.message);
  process.exitCode = 1;
});