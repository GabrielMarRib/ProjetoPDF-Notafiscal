const xlsx = require('xlsx');
const puppeteer = require('puppeteer');
const path = require('path');

// CONFIGURAÇÕES
const NOME_DO_ARQUIVO = 'dados.xlsb'; 
const NOME_DA_COLUNA = 'CHAVES'; 
const NOME_COLUNA_STATUS = 'STATUS'; 
const CAMINHO_ARQUIVO = path.resolve(__dirname, `./excel/${NOME_DO_ARQUIVO}`);
const URL_ALVO = 'https://meudanfe.com.br/'; 
const SALVAR_A_CADA_X_ITENS = 20; // <--- NOVA CONFIGURAÇÃO: Salva a cada 5 itens

function lerExcelCompleto() {
    console.log('📖 Lendo arquivo Excel...');
    const workbook = xlsx.readFile(CAMINHO_ARQUIVO);
    const nomeDaPrimeiraAba = workbook.SheetNames[0];
    const planilha = workbook.Sheets[nomeDaPrimeiraAba];
    return xlsx.utils.sheet_to_json(planilha, { defval: "" }); 
}

function salvarProgresso(dadosAtuais) {
    try {
        console.log('   💾 Iniciando gravação no disco (pode congelar por uns segundos)...');
        console.time('Tempo de Salvamento'); // Começa a contar o tempo
        
        const novaSheet = xlsx.utils.json_to_sheet(dadosAtuais);
        const novoWorkbook = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(novoWorkbook, novaSheet, "Planilha1");
        
        xlsx.writeFile(novoWorkbook, CAMINHO_ARQUIVO);
        
        console.timeEnd('Tempo de Salvamento'); // Mostra quanto tempo levou
        console.log('   ✅ Excel atualizado.');
    } catch (erro) {
        console.error('   ❌ ERRO AO SALVAR EXCEL:', erro.message);
    }
}

(async () => {
    try {
        const listaDeLinhas = lerExcelCompleto();
        let itensProcessadosNestaRodada = 0; // Contador para controlar o salvamento

        if (listaDeLinhas.length === 0) {
            console.error(`❌ Planilha vazia.`);
            return;
        }

        console.log(`✅ ${listaDeLinhas.length} linhas carregadas.`);
        console.log('🔌 Conectando ao Chrome...');

        const browser = await puppeteer.connect({
            browserURL: 'http://127.0.0.1:9222',
            defaultViewport: null
        });

        console.log('✅ Conectado!');
        const pages = await browser.pages();
        const page = pages[0]; 

        await page.goto(URL_ALVO); 

        for (const [index, linha] of listaDeLinhas.entries()) {
            const chave = linha[NOME_DA_COLUNA];

            if (!chave) continue;
            if (linha[NOME_COLUNA_STATUS] === 'OK') {
                // Se quiser logar que pulou, descomente abaixo, se não, deixa limpo
                // console.log(`⏩ Linha ${index + 1} OK.`);
                continue;
            }

            console.log(`\nProcessando ${index + 1}/${listaDeLinhas.length}: ${chave}`);

            try {
                await page.waitForSelector('#searchTxt', { timeout: 10000 });

                await page.evaluate((valor) => {
                    const input = document.querySelector('#searchTxt');
                    input.value = ''; 
                    input.value = valor; 
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                }, String(chave));

                await new Promise(r => setTimeout(r, 1000));
                await page.click('#searchBtn');

                console.log('   👀 Aguardando botão de download...');
                await page.waitForSelector('#downloadDaBtn', { visible: true, timeout: 0 });
                
                console.log('   ✅ Clicando...');
                await page.click('#downloadDaBtn');

                await new Promise(r => setTimeout(r, 2000));

                // --- SUCESSO ---
                listaDeLinhas[index][NOME_COLUNA_STATUS] = 'OK';
                itensProcessadosNestaRodada++;

                // --- LÓGICA DE SALVAMENTO OTIMIZADA ---
                // Só salva se processou X itens OU se é o último item da lista
                if (itensProcessadosNestaRodada % SALVAR_A_CADA_X_ITENS === 0 || index === listaDeLinhas.length - 1) {
                    console.log(`   📦 Lote de ${SALVAR_A_CADA_X_ITENS} itens atingido.`);
                    salvarProgresso(listaDeLinhas);
                } else {
                    console.log(`   📝 Marcado como OK na memória (Salvamento pendente: ${itensProcessadosNestaRodada % SALVAR_A_CADA_X_ITENS}/${SALVAR_A_CADA_X_ITENS})`);
                }

                console.log('   -> Voltando página...');
                await page.goBack(); 
                
                await page.waitForSelector('#searchTxt', { timeout: 0 });
                await page.evaluate(() => document.querySelector('#searchTxt').value = '');

            } catch (erro) {
                console.error(`   ❌ ERRO na chave: ${chave}`);
                await page.goto(URL_ALVO);
            }
        }
        
        // Salvamento final de garantia
        console.log('💾 Salvando progresso final...');
        salvarProgresso(listaDeLinhas);
        console.log('🏁 Finalizado!');

    } catch (error) {
        console.error('❌ Erro geral:', error);
    }
})();