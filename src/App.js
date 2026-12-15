import React, { useEffect, useState } from 'react';
import BookingBlock from './BookingBlock';
import BookingEdit from './BookingEdit';
import AdminArea from './admin/AdminArea';
import { parseEditHash } from './bookingEditUtils';
import ContactWindow from "./ContactWindow";
import AllGallery from './Portfolio-Components/AllGallery';
import PersonalShooting from './Portfolio-Components/PersonalShooting';
import StreetStyle from './Portfolio-Components/StreetStyle';
import LoveStory from './Portfolio-Components/LoveStory';
import Pregnant from './Portfolio-Components/Pregnant';
import FaqBlock from './FaqBlock';

function LandingPage() {
  const [showContactWindow, setShowContactWindow] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('All');

  const renderComponent = () => {
    switch(selectedCategory){
      case 'All':
        return <AllGallery/>;
      case 'PersonalShooting':
        return <PersonalShooting/>;
      case 'StreetStyle':
        return <StreetStyle/>;
      case 'LoveStory':
        return <LoveStory/>;
      case 'Pregnant':
        return <Pregnant/>;
      default:
        return <AllGallery/>;
    }
  };

  const openContactWindow = () => setShowContactWindow(true);
  const closeContactWindow = () => setShowContactWindow(false);

  const upButton = () => {
    window.scrollTo({top: 0, left: 0, behavior: 'smooth'})
  }

  const toBlock = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div>
      <header>
        <div className="navigation">
          <button onClick={upButton}>Головна</button>
          <button onClick={() => toBlock('services')}>Послуги</button>
          <button onClick={() => toBlock('portfolio')}>Портфоліо</button>
          <button onClick={() => toBlock('booking')}>Запис</button>
          <button onClick={() => toBlock('guarantees')}>Гарантії</button>
          <button onClick={() => toBlock('faq')}>FAQ</button>
        </div>
        <div className="contacts">
          <button onClick={openContactWindow}>Контакти</button>
        </div>
        <a className='instagram-logo' href="https://www.instagram.com/katerinn.video?utm_source=ig_web_button_share_sheet&igsh=ZDNlZDc0MzIxNw%3D%3D" target="_blank" rel="noopener noreferrer">
          <img src={`${process.env.PUBLIC_URL}/icons/instagram.png`} alt="Instagram"/>
        </a>
      </header>

      <ContactWindow show={showContactWindow} onClose={closeContactWindow} />

      <div className="welcome-block">
        <div className='main-info'>
          <h1>Фотографиня <span className='Katerina'>Катерина</span></h1>
          <h2>Світло. Справжність. Ти.</h2>
          <button className="booking-cta" onClick={() => toBlock('booking')}>Записатися на фотосесію</button>
        </div>
        <div><img className='main-photo' src={`${process.env.PUBLIC_URL}/images/all/Katerinn_MAIN_PHOTO.jpg`} alt="Фотографиня Катерина"/></div>
      </div>

      <div className='service-block' id='services' draggable="false">
        <h1 style={{fontSize: '52px'}}>ПОСЛУГИ</h1>
        <div className="margin-text">
          <p>
            Зупиняю час в об'єктиві. Ознайомтеся з моїми фотопослугами:
          </p>

            <div className='tag-services'>
              <div className='tag-icon'><img src={`${process.env.PUBLIC_URL}/icons/check.png`} alt=""/></div>
              <span>Портретні зйомки</span>
            </div>
            <div className='tag-services'>
              <div className='tag-icon'><img src={`${process.env.PUBLIC_URL}/icons/check.png`} alt=""/></div>
              <span>Фотографування подій</span>
            </div>
            <div className='tag-services'>
              <div className='tag-icon'><img src={`${process.env.PUBLIC_URL}/icons/check.png`} alt=""/></div>
              <span>Креативні фотопроєкти</span>
            </div>
            <div className='tag-services'>
              <div className='tag-icon'><img src={`${process.env.PUBLIC_URL}/icons/check.png`} alt=""/></div>
              <span>Ретушування зображень</span>
            </div>
            <div className='tag-services'>
              <div className='tag-icon'><img src={`${process.env.PUBLIC_URL}/icons/check.png`} alt=""/></div>
              <span>Студійні зйомки</span>
            </div>
            <div className='tag-services'>
              <div className='tag-icon'><img src={`${process.env.PUBLIC_URL}/icons/check.png`} alt=""/></div>
              <span>Сімейні фотосесії</span>
            </div>

          <p>
            Напишіть мені, щоб дізнатися більше про мою роботу, або <button className="booking-inline" onClick={() => toBlock('booking')}>забронюйте зйомку онлайн</button>.
          </p>
        </div>
      </div>

      <div className="portfolio-block" id="portfolio">
        <h1>ПОРТФОЛІО</h1>

        
        <div style={{display:"flex", justifyContent:"center", marginBottom:"20px"}}>
          <p className={`tag ${selectedCategory === 'All' ? 'selected' : ''}`} onClick={() => setSelectedCategory('All')}>
            All photos
          </p>
          <p className={`tag ${selectedCategory === 'LoveStory' ? 'selected' : ''}`} onClick={() => setSelectedCategory('LoveStory')}>
            Love story
          </p>
          <p className={`tag ${selectedCategory === 'Pregnant' ? 'selected' : ''}`} onClick={() => setSelectedCategory('Pregnant')}>
            Pregnant
          </p>
          <p className={`tag ${selectedCategory === 'StreetStyle' ? 'selected' : ''}`} onClick={() => setSelectedCategory('StreetStyle')}>
            Street style
          </p>
          <p className={`tag ${selectedCategory === 'PersonalShooting' ? 'selected' : ''}`} onClick={() => setSelectedCategory('PersonalShooting')}>
            Personal shooting
          </p>
        </div>

        <div className='abrakadabra'>
          {renderComponent()}
        </div>
      </div>

      <BookingBlock />

      <div className='guaranties-block' id='guarantees'>
        <h1>ГАРАНТІЇ</h1>

        <div className='guarantie'>
          <img src={`${process.env.PUBLIC_URL}/icons/checklist.png`} alt=""/>
          <p>Якість — професійна обробка та відбір найкращих кадрів.</p>
        </div>
        <div className='guarantie'>
          <img src={`${process.env.PUBLIC_URL}/icons/checklist.png`} alt=""/>
          <p>Терміни — фото вчасно, або знижка.</p>
        </div>
        <div className='guarantie'>
          <img src={`${process.env.PUBLIC_URL}/icons/checklist.png`} alt=""/>
          <p>Конфіденційність — без публікації без вашої згоди.</p>
        </div>
        <div className='guarantie'>
          <img src={`${process.env.PUBLIC_URL}/icons/checklist.png`} alt=""/>
          <p>Прозорість — чіткий договір і зрозумілі умови.</p>
        </div>
        <div className='guarantie'>
          <img src={`${process.env.PUBLIC_URL}/icons/checklist.png`} alt=""/>
          <p>Підтримка на всіх етапах — від підготовки до фінальних фото.
          </p>
        </div>
        <div className='guarantie'>
          <img src={`${process.env.PUBLIC_URL}/icons/checklist.png`} alt=""/>
          <p>Індивідуальний підхід — зйомка під ваш стиль та запит.</p>
        </div>
      </div>

      <div className='faq-block' id='faq'>
        <h1>FAQ</h1>
        <div className='faq'>
          <div>
            <div className='question-element-opener'>
            <FaqBlock question="Як забронювати фотосесію?" answer="Скористайтеся формою онлайн-запису або зв’яжіться зі мною в соцмережах, щоб узгодити дату." />
            </div>
            <div className='question-element'>
              <FaqBlock question="Де відбуваються зйомки?" answer="На вулиці, у студії чи за домовленістю, все обговоримо заздалегідь." />
            </div>
            <div className='question-element'>
              <FaqBlock question="Ви обробляєте фотографії?" answer="Так, всі знімки проходять корекцію кольору і легку ретуш." />
            </div>
            <div className='question-element'>
              <FaqBlock question="Що робити, якщо буде йти дощ / погана погода?" answer="Перенесемо зйомку або підберемо альтернативну локацію." />
            </div>
            <div className='question-element'>
              <FaqBlock question="Чи можна прийти з другом / сім'єю / домашньою твариною?" answer="Звісно! Чим тепліше компанія, тим живіше кадри." />
            </div>
            <div className='question-element'>
              <FaqBlock question="Ви публікуєте фото клієнтів у портфоліо?" answer="Тільки за вашою згодою. Конфіденційність важлива." />
            </div>
            <div className='question-element-closer'>
              <FaqBlock question="Яка вартість фотосесії?" answer="Залежить від формату. Але найчастіше вона договірна." />
            </div>
          </div>
        </div>
      </div>

      <div className='bottom-part'>
        <img src={`${process.env.PUBLIC_URL}/images/full-logo.jpg`} alt="Katya Photography"/>
        <p>© 2025 Katerinn Video. Усі права застережено.</p>
        <a className='admin-footer-link' href='#/login'>Вхід адміністратора</a>
      </div>
    </div>
  );
}

function App() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [hash]);
  const route = parseEditHash(hash);
  if (route.isEdit) return <BookingEdit key={hash} token={route.token} />;
  if (hash === '#/login' || hash === '#/admin') return <AdminArea />;
  return <LandingPage />;
}

export default App;
