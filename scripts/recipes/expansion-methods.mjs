const finish = (group, uk, en) => group.uk.length
  ? [`${uk} ${group.uk}.`, `${en} ${group.en}.`]
  : ['Розкладіть готову страву на порції та подавайте.', 'Divide the finished dish into portions and serve.'];

export function makeInstructions(method, [main, second, liquid, topping], { time, temperature, safe, prep, wait }) {
  const stove = `варіть ${time} хв на слабкому вогні`;
  const stovetop = `simmer over low heat for ${time} min`;
  const check = safe ? ` Перевірте термометром температуру в найтовстішій частині. Вона має досягти ${safe} °C.` : '';
  const checkEn = safe ? ` Use a thermometer to check that the thickest part reaches ${safe} °C.` : '';
  const pan = [`Розігрійте сковороду на середньому вогні. Для смаження використайте ${liquid.uk}.`, `Heat a pan over medium heat. For frying, use ${liquid.en}.`];
  const mix = [`Підготуйте основу — ${main.uk}. З’єднайте її з рештою суміші — ${second.uk}.`,
    `Prepare the base — ${main.en}. Combine it with the rest of the mixture — ${second.en}.`];
  const garnish = finish(topping, 'Наприкінці додайте', 'Finish with');
  const oven = [`Розігрійте духовку до ${temperature} °C. Підготуйте форму, за потреби вистеліть її пергаментом.`,
    `Heat the oven to ${temperature} °C. Prepare a baking dish and line it with parchment if needed.`];
  switch (method) {
    case 'porridge':
      return [
        [`Відміряйте основу — ${main.uk}. Крупу, якщо її треба промити, промийте в ситі й дайте воді стекти.`, `Measure the base — ${main.en}. If the grain needs rinsing, rinse it in a sieve and drain well.`],
        [`Нагрійте рідину для каші — ${second.uk}. Всипте основу, перемішайте й ${stove}, доки каша стане м’якою та кремовою. Перемішуйте по дну, щоб вона не пригоріла.`,
          `Heat the porridge liquid — ${second.en}. Stir in the base and ${stovetop} until soft and creamy. Stir along the bottom to stop it catching.`],
        finish(liquid, 'Перед подачею додайте', 'Add before serving'),
        ...(topping.uk ? [garnish] : []),
      ];
    case 'soup':
    case 'puree':
      return [
        [`Підготуйте ароматичну основу — ${main.uk}. Наріжте овочі невеликими шматочками та прогрійте їх у каструлі на середньому вогні, доки цибуля або овочі почнуть м’якшати.`,
          `Prepare the aromatic base — ${main.en}. Cut the vegetables into small pieces and warm them in a pot over medium heat until the onion or vegetables begin to soften.`],
        [`Підготуйте й додайте наповнення — ${second.uk}. Овочі ріжте приблизно однаковими шматочками. Суху крупу, якщо вона є, промийте, а консервовані бобові відцідіть.`,
          `Prepare and add the main ingredients — ${second.en}. Cut vegetables to a similar size. Rinse any dry grain and drain any canned beans.`],
        [`Додайте рідину та приправи — ${liquid.uk}. Доведіть до кипіння і ${stove} до м’якості овочів або крупи.${check}`,
          `Add the liquid and seasoning — ${liquid.en}. Bring to a boil and ${stovetop} until the vegetables or grain are tender.${checkEn}`],
        ...(method === 'puree' ? [['Зніміть каструлю з вогню. Подрібніть суп занурювальним блендером до однорідності, тримаючи насадку під поверхнею.', 'Take the pot off the heat. Blend until smooth with an immersion blender, keeping the blade submerged.']] : []),
        garnish,
      ];
    case 'roast':
      return [oven,
        [`Підготуйте основні продукти — ${main.uk}. Розкладіть у формі одним шаром. Підготуйте й додайте ${second.uk}.`,
          `Prepare the main ingredients — ${main.en}. Arrange in a single layer in the dish. Prepare and add ${second.en}.`],
        [`Додайте і розподіліть приправи — ${liquid.uk}. Запікайте ${time} хв, доки овочі легко проколюватимуться виделкою, а відкриті краї підрум’яняться.${check}`,
          `Add and distribute the seasoning — ${liquid.en}. Bake for ${time} min, until the vegetables are fork-tender and exposed edges are golden.${checkEn}`],
        garnish];
    case 'braise':
      return [
        [`Наріжте основу порційними шматочками — ${main.uk}. Обсушіть поверхню. Розігрійте глибоку сковороду та підрум’яньте шматочки з усіх боків порціями.`,
          `Cut the main ingredients into serving pieces — ${main.en}. Pat the surface dry. Heat a deep pan and brown the pieces on every side in batches.`],
        [`Підготуйте овочі й олію — ${second.uk}. Перемішуйте овочі на середньому вогні, доки вони почнуть м’якшати. Поверніть підрум’янені шматочки.`,
          `Prepare the vegetables and oil — ${second.en}. Stir the vegetables over medium heat until they begin to soften. Return the browned pieces.`],
        [`Додайте продукти для соусу — ${liquid.uk}. Доведіть до тихого кипіння, накрийте і тушкуйте ${time} хв до м’якості. Якщо соус рідкий, відкрийте кришку на останні кілька хвилин.${check}`,
          `Add the sauce ingredients — ${liquid.en}. Bring to a gentle simmer, cover and cook for ${time} min until tender. If the sauce is thin, uncover for the last few minutes.${checkEn}`],
        garnish,
      ];
    case 'grain':
      return [
        [`Відміряйте основу — ${main.uk}. Переберіть крупу й промийте її в ситі, якщо це потрібно.`, `Measure the base — ${main.en}. Pick over the grain and rinse in a sieve if needed.`],
        [`Підготуйте додатки — ${second.uk}. Наріжте овочі невеликими шматочками. Прогрійте їх у глибокій сковороді на середньому вогні до м’якості.`,
          `Prepare the add-ins — ${second.en}. Cut vegetables into small pieces. Warm them in a deep pan over medium heat until they soften.`],
        [`Вмішайте основу, додайте рідину й приправи — ${liquid.uk}. Накрийте і ${stove}, доки крупа стане м’якою та вбере більшість рідини. Дайте постояти 5 хв під кришкою.`,
          `Stir in the base, the liquid and seasonings — ${liquid.en}. Cover and ${stovetop} until tender and most of the liquid is absorbed. Rest covered for 5 min.`], garnish,
      ];
    case 'patty':
      return [mix,
        ['Сформуйте пласкі котлетки однакової товщини, приблизно 1,5 см. Якщо маса прилипає, змочіть долоні водою.', 'Shape into even patties about 1.5 cm thick. Wet your hands with water if the mixture sticks.'],
        pan,
        [`Смажте приблизно ${Math.ceil(time / 2)} хв з кожного боку. Переверніть, коли краї тримають форму й низ легко відходить від сковороди.${check}`,
          `Fry for about ${Math.ceil(time / 2)} min per side. Turn once the edges hold their shape and the bottom releases easily.${checkEn}`], garnish];
    case 'salad':
      return [
        [`Підготуйте основу — ${main.uk}. Охолодіть варені продукти перед змішуванням. Промийте й обсушіть свіжі овочі та зелень.`, `Prepare the base — ${main.en}. Cool cooked ingredients before mixing. Wash and dry fresh produce and herbs.`],
        [`Підготуйте решту — ${second.uk}. Наріжте шматочками на один укус, якщо рецепт не передбачає терку. З’єднайте в широкій мисці.`, `Prepare the remaining ingredients — ${second.en}. Cut into bite-size pieces unless grating. Combine in a wide bowl.`],
        [`Змішайте заправку — ${liquid.uk}. Полийте салат перед подачею та обережно перемішайте, щоб м’які інгредієнти не розпалися.`, `Mix the dressing — ${liquid.en}. Dress just before serving and toss gently to keep soft ingredients intact.`], garnish,
      ];
    case 'spread':
      return [
        [`Підготуйте основу — ${main.uk}. Вимийте овочі. Якщо використовуєте консервовані бобові, промийте їх, відцідіть і дайте зайвій воді стекти.`, `Prepare the base — ${main.en}. Wash the vegetables. If using canned beans, rinse, drain and let excess water drip off.`],
        [`Розімніть основу виделкою або подрібніть до потрібної текстури. Вмішайте ${second.uk}. Підготуйте до подачі ${liquid.uk}.`, `Mash the base with a fork or blend to the desired texture. Stir in ${second.en}. Prepare ${liquid.en} for serving.`],
        garnish,
      ];
    case 'quickbread':
      return [oven,
        [`Окремо перемішайте сухі продукти — ${main.uk}. В іншій мисці з’єднайте вологі продукти — ${second.uk}.`, `Mix the dry ingredients separately — ${main.en}. In another bowl, combine the wet ingredients — ${second.en}.`],
        [`Перемішайте суху й вологу суміші лише до зникнення сухої муки. Вмішайте ${liquid.uk}. Викладіть у форму, не ущільнюючи тісто.`, `Mix wet and dry only until no dry flour remains. Fold in ${liquid.en}. Transfer to the pan without packing the batter.`],
        [`Випікайте ${time} хв до рум’яного верху. Дерев’яна шпажка з центру має вийти без мокрого тіста. Остудіть у формі 10 хв.`, `Bake for ${time} min until golden. A skewer through the center should come out with no wet dough. Cool in the pan for 10 min.`], garnish];
    case 'yeast':
      return [
        [`Змішайте суху основу — ${main.uk}. Додайте вологі продукти — ${second.uk}. Рідина має бути ледь теплою. Замісіть м’яке тісто й накрийте миску.`,
          `Mix the dry base — ${main.en}. Add the wet ingredients — ${second.en}. Use lukewarm liquid. Knead to a soft dough and cover the bowl.`],
        [`Дайте тісту підрости приблизно вдвічі. Сформуйте вироби, додайте ${liquid.uk}. Поки духовка гріється, дайте виробам підрости ще раз. Загальний час вистоювання приблизно ${wait} хв.`,
          `Let the dough rise until roughly doubled. Shape it and add ${liquid.en}. Allow another rise while the oven heats. Total proving time is about ${wait} min.`],
        oven,
        [`Випікайте ${time} хв, доки вироби підрум’яняться і низ звучатиме порожньо, якщо легенько постукати. Перед нарізанням охолодіть на решітці.`,
          `Bake for ${time} min until golden and the base sounds hollow when tapped. Cool on a rack before slicing.`], garnish,
      ];
    case 'pastry':
      return [oven,
        [`Підготуйте начинку — ${second.uk}. Відтисніть надлишок рідини. Якщо начинка була гарячою, повністю охолодіть.`,
          `Prepare the filling — ${second.en}. Remove excess liquid. If the filling was hot, cool it fully.`],
        [`Розгорніть основу — ${main.uk}. Розділіть і розкладіть начинку, залишаючи краї чистими. Защипніть шви, покладіть на деко. Додайте ${liquid.uk}.`,
          `Unroll the base — ${main.en}. Divide and fill, keeping the edges clear. Seal the seams and put on a tray. Add ${liquid.en}.`],
        [`Випікайте ${time} хв до золотистої поверхні. Дайте постояти 5 хв, перш ніж розрізати.`, `Bake for ${time} min until golden. Rest for 5 min before cutting.`], garnish,
      ];
    case 'custard':
      return [oven,
        [`Підготуйте основу — ${main.uk}. Розкладіть рівним шаром у формі або викладіть у миску, якщо основа однорідна.`,
          `Prepare the base — ${main.en}. Spread evenly in the dish, or put in a mixing bowl if it is a uniform mixture.`],
        [`Перемішайте заливку — ${second.uk}. Розподіліть її поверх основи або вмішайте до однорідної основи. Додайте ${liquid.uk}.`,
          `Mix the custard — ${second.en}. Pour over a layered base or stir into a uniform base. Add ${liquid.en}.`],
        [`Запікайте ${time} хв, до схоплених країв і майже нерухомого центру. Дайте постояти 10 хв, щоб порції краще тримали форму.`,
          `Bake for ${time} min, until the edges set and the center barely jiggles. Rest for 10 min so portions hold their shape.`], garnish,
      ];
    case 'crumble':
      return [oven,
        [`Підготуйте фрукти — ${main.uk}. Вийміть кісточки або серцевини. Наріжте й розкладіть у формі. Вмішайте ${second.uk}.`, `Prepare the fruit — ${main.en}. Remove pits or cores. Cut and spread in the dish. Mix in ${second.en}.`],
        [`Для крихти перемішайте ${liquid.uk}. Розітріть пальцями до нерівних грудочок і розсипте по начинці.`, `For the crumble, mix ${liquid.en}. Rub between your fingers into uneven crumbs and scatter over the filling.`],
        [`Випікайте ${time} хв, доки краї начинки булькатимуть, а верх стане золотистим. Остудіть 10 хв.`, `Bake for ${time} min until the filling bubbles at the edges and the topping is golden. Cool for 10 min.`], garnish,
      ];
    case 'pancake':
      return [mix, ...(wait ? [[`Залиште тісто на ${wait} хв, щоб борошно ввібрало рідину або щоб тісто підросло, якщо воно дріжджове.`, `Rest the batter for ${wait} min so the flour hydrates, or the batter rises if it contains yeast.`]] : []), pan,
        [`Викладайте тісто порціями. Перевертайте, коли краї підсохнуть і низ стане золотистим. На другу сторону дайте ще приблизно 1–2 хв.`,
          `Spoon the batter onto the pan in batches. Flip when the edges look dry and the bottom is golden. Cook the other side for roughly 1–2 min.`], garnish,
      ];
    default:
      throw new Error(`Unknown method: ${method}`);
  }
}
