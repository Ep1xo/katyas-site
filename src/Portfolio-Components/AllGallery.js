import React from "react";

const AllGallery = () => {

  return (
    <div className="photos-flex">
      <div className="all-photos">
        <img src={`${process.env.PUBLIC_URL}/images/all/Alice_orange_first_place.JPG`} alt="Приклад портретної фотосесії"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Alice_blue.JPG`} alt="Приклад портретної фотосесії"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Alice_pink.JPG`} alt="Приклад портретної фотосесії"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Alice_white.JPG`} alt="Приклад портретної фотосесії"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Alice_black.JPG`} alt="Приклад портретної фотосесії"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Couple_1.jpg`} alt="Приклад фотосесії Love story"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Couple_2.jpg`} alt="Приклад фотосесії Love story"/>

        <img src={`${process.env.PUBLIC_URL}/images/all/Couple_4.jpg`} alt="Приклад фотосесії Love story"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Kat_Sis_1.jpg`} alt="Приклад фотосесії вагітності"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Kat_Sis_2.jpg`} alt="Приклад фотосесії вагітності"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Kat_Sis_3.jpg`} alt="Приклад фотосесії вагітності"/>

        <img src={`${process.env.PUBLIC_URL}/images/all/Kat_Sis_5.jpg`} alt="Приклад фотосесії вагітності"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Kat_Sis_6.jpg`} alt="Приклад фотосесії вагітності"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Miron_1.jpg`} alt="Приклад фотосесії Street style"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Miron_2.jpg`} alt="Приклад фотосесії Street style"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/Miron_3.jpg`} alt="Приклад фотосесії Street style"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/liza_1.jpg`} alt="Приклад фотосесії Street style"/>
        <img src={`${process.env.PUBLIC_URL}/images/all/liza_2.jpg`} alt="Приклад фотосесії Street style"/>
      </div>
    </div>
  )  
}

export default AllGallery;