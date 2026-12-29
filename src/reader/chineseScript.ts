export type ReaderScriptMode = 'original' | 'simplified' | 'traditional';

const SIMPLIFIED_CHARS =
  '万与专业东丝两严丧个丰临为丽举么义乐习乡书买乱争于亏云亚产亲亿仅从仓仪们价众优会传伤伦伪体余侠侦侧侨俩倾偿儿党兰关兴养兽册军农决况冻净凉准减几凤凭凯击划刘则刚创删别剂劝办务动励劲劳势区医华协单卖占卢卫却厂厅历压厌厕双发变叙叶号叹听启吴员响哑唤围图圆团国园圣场坏块坚坛坝垫垒堕墙壮声处备复够头夹夺奋奖奥妇妈妩娱孙学宁实审写宽宝宠将寻导对尔尘尝尧尽层属岁岛岭币帅师帐带帮干广庄庆应废库庙开异弃张弯弹强归当录彻径忆忧怀态怜总恋恶恼惊惧惨惩惯愤愿战戏户扑执扩扫扬扰抚护报担拟拥拨择挂挥损换据摄摆摇摊敌数断无时显晓晕暂术机杀杂权条来杨极构枪标栈栏树样档桥梦检欧欢残毁毕气汉汤沟没沧泽浅测济浏浑浓涨润淀温游满滥灯灵灾点烂烧热烦爱爷状犹独狱猎猫献环现电画畅疗疯盖盘睁瞒矿码确礼离种积称稳穷窃竞笔签简类系紧纠红纤约级纪纯纸纹纳纵纷线组细织终经结绕绘给络绝统继续维绿编练缘网罗罚联聪肠肤肿脑脚脸腊舍舰舱节范荐药获蓝艺虑虫虽补装裤见观规视览觉触计订认讨让训议记讲许论设访证评识诉词译试诗话该详语误说请诺读课谁调谅谈谊谋谢谨谷贝贞负贡财责贤败货质购贮贯费贴贵贷贸贺资赏赖赛赞赢赵赶趋践跃车转轮轻载较辅辆辈辉辑输辞辩达迁过迈运进远违连迟选逊递逻遗还这邻郁郑采里鉴针钟钢钥钩钱钻铁铃铅银链锁错锦键镇镜长门闪闭问闲间闻阅队阶际陆陈险随隐难雏雾静面页顶项顺须顿预领颇频题颜额风飞饭饮饰馆马驾骄验骤鱼鲜鸟鸡鸣麦黄齐齿龄龙龟';
const TRADITIONAL_CHARS =
  '萬與專業東絲兩嚴喪個豐臨為麗舉麼義樂習鄉書買亂爭於虧雲亞產親億僅從倉儀們價眾優會傳傷倫偽體餘俠偵側僑倆傾償兒黨蘭關興養獸冊軍農決況凍淨涼準減幾鳳憑凱擊劃劉則剛創刪別劑勸辦務動勵勁勞勢區醫華協單賣佔盧衛卻廠廳歷壓厭廁雙發變敘葉號嘆聽啟吳員響啞喚圍圖圓團國園聖場壞塊堅壇壩墊壘墮牆壯聲處備復夠頭夾奪奮獎奧婦媽嫵娛孫學寧實審寫寬寶寵將尋導對爾塵嘗堯盡層屬歲島嶺幣帥師帳帶幫幹廣莊慶應廢庫廟開異棄張彎彈強歸當錄徹徑憶憂懷態憐總戀惡惱驚懼慘懲慣憤願戰戲戶撲執擴掃揚擾撫護報擔擬擁撥擇掛揮損換據攝擺搖攤敵數斷無時顯曉暈暫術機殺雜權條來楊極構槍標棧欄樹樣檔橋夢檢歐歡殘毀畢氣漢湯溝沒滄澤淺測濟瀏渾濃漲潤澱溫遊滿濫燈靈災點爛燒熱煩愛爺狀猶獨獄獵貓獻環現電畫暢療瘋蓋盤睜瞞礦碼確禮離種積稱穩窮竊競筆簽簡類係緊糾紅纖約級紀純紙紋納縱紛線組細織終經結繞繪給絡絕統繼續維綠編練緣網羅罰聯聰腸膚腫腦腳臉臘捨艦艙節範薦藥獲藍藝慮蟲雖補裝褲見觀規視覽覺觸計訂認討讓訓議記講許論設訪證評識訴詞譯試詩話該詳語誤說請諾讀課誰調諒談誼謀謝謹穀貝貞負貢財責賢敗貨質購貯貫費貼貴貸貿賀資賞賴賽贊贏趙趕趨踐躍車轉輪輕載較輔輛輩輝輯輸辭辯達遷過邁運進遠違連遲選遜遞邏遺還這鄰鬱鄭採裡鑑針鐘鋼鑰鉤錢鑽鐵鈴鉛銀鏈鎖錯錦鍵鎮鏡長門閃閉問閒間聞閱隊階際陸陳險隨隱難雛霧靜麵頁頂項順須頓預領頗頻題顏額風飛飯飲飾館馬駕驕驗驟魚鮮鳥雞鳴麥黃齊齒齡龍龜';

const S2T = new Map<string, string>();
const T2S = new Map<string, string>();

for (let i = 0; i < SIMPLIFIED_CHARS.length; i++) {
  const s = SIMPLIFIED_CHARS[i];
  const t = TRADITIONAL_CHARS[i];
  if (!S2T.has(s)) S2T.set(s, t);
  if (!T2S.has(t)) T2S.set(t, s);
}

/**
 * Lightweight zero-dependency Simplified <-> Traditional Chinese character converter
 * for instant reader display switching without mutating stored chapter text.
 */
export function convertChineseScript(text: string, mode: ReaderScriptMode = 'original'): string {
  if (!text || mode === 'original') return text;
  const table = mode === 'traditional' ? S2T : T2S;
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    out += table.get(ch) ?? ch;
  }
  return out;
}
